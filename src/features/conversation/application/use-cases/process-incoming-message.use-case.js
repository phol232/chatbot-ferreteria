import { ConcurrencyError } from '../../../../shared/domain/errors.js';
import { buildInstructions } from '../agent/instructions.js';
import { REGISTER_UNANSWERED_QUESTION } from '../agent/tools/register-unanswered-question.tool.js';
import { GREETING, TECHNICAL_ISSUE, UNSUPPORTED_MESSAGE, WELCOME_BACK, containsNoInformation, startsWithGreeting } from '../../domain/phrases.js';

export const MESSAGE_KINDS = Object.freeze({ TEXT: 'text', GET_STARTED: 'get_started', UNSUPPORTED: 'unsupported' });

const MAX_TEXT_LENGTH = 2000;

export class ProcessIncomingMessage {
  constructor({ registerContact, customerRepository, conversationRepository, messageRepository, agentRunner, registerUnansweredQuestion, businessCalendar, clock, logger, historyLimit = 20, lockTimeoutSeconds = 45 }) {
    this.registerContact = registerContact;
    this.customerRepository = customerRepository;
    this.conversationRepository = conversationRepository;
    this.messageRepository = messageRepository;
    this.agentRunner = agentRunner;
    this.registerUnansweredQuestion = registerUnansweredQuestion;
    this.businessCalendar = businessCalendar;
    this.clock = clock;
    this.logger = logger;
    this.historyLimit = historyLimit;
    this.lockTimeoutSeconds = lockTimeoutSeconds;
  }

  async execute({ channel, externalId, text = '', kind = MESSAGE_KINDS.TEXT, requestId = null }) {
    const log = this.logger.child({ channel, requestId });
    const { customer, conversation } = await this.registerContact.execute({ channel, externalId });
    try {
      return await this.conversationRepository.withLock(
        conversation.id,
        () => this.#handle({ customer, text: String(text).trim().slice(0, MAX_TEXT_LENGTH), kind, log }),
        { timeoutSeconds: this.lockTimeoutSeconds }
      );
    } catch (error) {
      if (error instanceof ConcurrencyError) {
        log.warn({ conversationId: conversation.id }, 'la conversación está ocupada');
        return { reply: TECHNICAL_ISSUE, conversationId: conversation.id, customerId: customer.id, fallback: true };
      }
      throw error;
    }
  }

  async #handle({ customer, text, kind, log }) {
    const conversation = await this.conversationRepository.getOrCreate(customer.id);
    const firstContact = await this.customerRepository.isFirstContact(customer.id);
    const base = { conversationId: conversation.id, customerId: customer.id, firstContact };

    if (kind === MESSAGE_KINDS.GET_STARTED || (kind === MESSAGE_KINDS.TEXT && text === '')) {
      const reply = firstContact ? GREETING : WELCOME_BACK;
      if (text) await this.messageRepository.append(conversation.id, { role: 'user', content: text });
      await this.messageRepository.append(conversation.id, { role: 'assistant', content: reply });
      return { ...base, reply, toolsUsed: [] };
    }

    if (kind === MESSAGE_KINDS.UNSUPPORTED) {
      const reply = firstContact ? `${GREETING}\n\n${UNSUPPORTED_MESSAGE}` : UNSUPPORTED_MESSAGE;
      await this.messageRepository.append(conversation.id, { role: 'user', content: '[mensaje no textual]' });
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
      const reply = firstContact ? `${GREETING}\n\n${TECHNICAL_ISSUE}` : TECHNICAL_ISSUE;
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

    let reply = result.text || TECHNICAL_ISSUE;
    if (firstContact && !startsWithGreeting(reply)) {
      reply = `${GREETING}\n\n${reply}`;
    }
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
    return { ...base, reply, toolsUsed: result.toolEvents.map((event) => event.name) };
  }
}
