import { ConcurrencyError, DomainError } from '../../../../shared/domain/errors.js';
import { formatPen } from '../../../../shared/domain/money.js';
import { withPaymentReminder } from '../payment-reminder.js';
import { buildInstructions } from '../agent/instructions.js';
import { REGISTER_UNANSWERED_QUESTION } from '../agent/tools/register-unanswered-question.tool.js';
import { MESSAGE_KINDS } from '../../domain/message-kind.js';
import { describeOrder } from '../../../orders/domain/order-detail.js';
import { GREETING, NOT_A_PHOTO, TECHNICAL_ISSUE, UNSUPPORTED_MESSAGE, WELCOME_BACK, containsNoInformation, startsWithGreeting } from '../../domain/phrases.js';

const MAX_TEXT_LENGTH = 2000;

function registeredOrderReply({ summary, payment }) {
  return `Aparté tus productos por ${summary.total}. ${payment.instructions}`;
}

export class ProcessIncomingMessage {
  constructor({ registerContact, customerRepository, conversationRepository, messageRepository, agentRunner, registerUnansweredQuestion, submitPaymentProof, businessCalendar, clock, logger, historyLimit = 20, lockTimeoutSeconds = 45 }) {
    this.registerContact = registerContact;
    this.customerRepository = customerRepository;
    this.conversationRepository = conversationRepository;
    this.messageRepository = messageRepository;
    this.agentRunner = agentRunner;
    this.registerUnansweredQuestion = registerUnansweredQuestion;
    this.submitPaymentProof = submitPaymentProof;
    this.businessCalendar = businessCalendar;
    this.clock = clock;
    this.logger = logger;
    this.historyLimit = historyLimit;
    this.lockTimeoutSeconds = lockTimeoutSeconds;
  }

  async execute({ channel, externalId, text = '', kind = MESSAGE_KINDS.TEXT, imageBase64 = null, requestId = null }) {
    const log = this.logger.child({ channel, requestId });
    const started = performance.now();
    const { customer, conversation } = await this.registerContact.execute({ channel, externalId });
    try {
      let waitMs = 0;
      const { timings, usage, ...response } = await this.conversationRepository.withLock(
        conversation.id,
        () => {
          waitMs = Math.round(performance.now() - started);
          return this.#handle({ customer, text: String(text).trim().slice(0, MAX_TEXT_LENGTH), kind, imageBase64, log });
        },
        { timeoutSeconds: this.lockTimeoutSeconds }
      );
      log.info({
        conversationId: conversation.id,
        totalMs: Math.round(performance.now() - started),
        waitMs,
        modelMs: timings?.modelMs ?? 0,
        toolsMs: timings?.toolsMs ?? 0,
        modelCalls: timings?.modelCalls ?? 0,
        tools: timings?.tools ?? [],
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        fallback: response.fallback ?? false
      }, 'mensaje procesado');
      return response;
    } catch (error) {
      if (error instanceof ConcurrencyError) {
        log.warn({ conversationId: conversation.id }, 'la conversación está ocupada');
        return { reply: TECHNICAL_ISSUE, conversationId: conversation.id, customerId: customer.id, fallback: true };
      }
      throw error;
    }
  }

  async #receiveProof({ customer, imageBase64 }) {
    try {
      const order = await this.submitPaymentProof.execute({ customerId: customer.id, imageBase64 });
      return `Recibimos tu captura. Tu pedido ${order.code} por ${formatPen(order.totalCents)} quedó registrado.\n\n${describeOrder(order)}\n\nLo prepararemos para la entrega.`;
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      if (error.code === 'NO_PENDING_ORDER') return 'Recibí tu imagen, pero no tienes ningún pedido esperando pago. ¿Te ayudo con un pedido?';
      return `${error.message}. ¿Puedes enviarme la captura correcta de tu pago?`;
    }
  }

  async #handle({ customer, text, kind, imageBase64, log }) {
    const conversation = await this.conversationRepository.getOrCreate(customer.id);
    const firstContact = await this.customerRepository.isFirstContact(customer.id);
    const base = { conversationId: conversation.id, customerId: customer.id, firstContact };

    if (kind === MESSAGE_KINDS.GET_STARTED || (kind === MESSAGE_KINDS.TEXT && text === '')) {
      const reply = firstContact ? GREETING : WELCOME_BACK;
      if (text) await this.messageRepository.append(conversation.id, { role: 'user', content: text });
      await this.messageRepository.append(conversation.id, { role: 'assistant', content: reply });
      return { ...base, reply, toolsUsed: [] };
    }

    if (kind === MESSAGE_KINDS.UNSUPPORTED || kind === MESSAGE_KINDS.FILE) {
      const answer = kind === MESSAGE_KINDS.FILE ? NOT_A_PHOTO : UNSUPPORTED_MESSAGE;
      const reply = firstContact ? `${GREETING}\n\n${answer}` : answer;
      await this.messageRepository.append(conversation.id, { role: 'user', content: kind === MESSAGE_KINDS.FILE ? '[archivo enviado por el cliente]' : '[mensaje no textual]' });
      await this.messageRepository.append(conversation.id, { role: 'assistant', content: reply });
      return { ...base, reply, toolsUsed: [] };
    }

    if (kind === MESSAGE_KINDS.IMAGE) {
      const answer = await this.#receiveProof({ customer, imageBase64 });
      const reply = firstContact ? `${GREETING}\n\n${answer}` : answer;
      await this.messageRepository.append(conversation.id, { role: 'user', content: '[imagen enviada por el cliente]' });
      await this.messageRepository.append(conversation.id, { role: 'assistant', content: reply });
      return { ...base, reply, toolsUsed: [] };
    }

    const history = (await this.messageRepository.recent(conversation.id, this.historyLimit))
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .map((message) => ({ type: 'message', role: message.role, content: message.content }));
    await this.messageRepository.append(conversation.id, { role: 'user', content: text });

    const localDateTime = this.clock.businessLocal().dateTime;
    const businessStatus = await this.businessCalendar.status(localDateTime);
    const context = { customer, conversation, state: conversation.state };

    let result;
    try {
      result = await this.agentRunner.run({
        instructions: (current) => buildInstructions({ localDateTime, businessStatus, firstContact, state: current.state }),
        history,
        userMessage: text,
        context
      });
    } catch (error) {
      log.error({ err: error, conversationId: conversation.id }, 'falló el agente');
      const answer = context.placedOrder ? registeredOrderReply(context.placedOrder) : TECHNICAL_ISSUE;
      const reply = firstContact ? `${GREETING}\n\n${answer}` : answer;
      await this.conversationRepository.saveState(conversation.id, context.state);
      await this.messageRepository.append(conversation.id, { role: 'assistant', content: reply });
      return { ...base, reply, toolsUsed: [], fallback: true };
    }

    for (const event of result.toolEvents) {
      await this.messageRepository.append(conversation.id, {
        role: 'tool',
        content: JSON.stringify(event.result),
        toolName: event.name,
        toolPayload: { arguments: event.arguments, ok: event.ok }
      });
    }

    let reply = result.text || (context.placedOrder ? registeredOrderReply(context.placedOrder) : TECHNICAL_ISSUE);
    if (firstContact && !startsWithGreeting(reply)) {
      reply = `${GREETING}\n\n${reply}`;
    }
    reply = withPaymentReminder(reply, { placedOrder: context.placedOrder, toolEvents: result.toolEvents });
    const registered = result.toolEvents.some((event) => event.name === REGISTER_UNANSWERED_QUESTION && event.ok);
    if (containsNoInformation(reply) && !registered) {
      await this.registerUnansweredQuestion.execute({ conversationId: conversation.id, question: text });
      log.info({ conversationId: conversation.id }, 'consulta sin respuesta registrada por la guarda');
    }

    await this.conversationRepository.saveState(conversation.id, context.state);
    await this.messageRepository.append(conversation.id, {
      role: 'assistant',
      content: reply,
      tokens: result.usage.inputTokens + result.usage.outputTokens || null
    });
    return { ...base, reply, toolsUsed: result.toolEvents.map((event) => event.name), timings: result.timings, usage: result.usage };
  }
}
