import { ProductRepositoryPort } from '../features/catalog/application/ports/outbound/product-repository.port.js';
import { OrderRepositoryPort } from '../features/orders/application/ports/outbound/order-repository.port.js';
import { CustomerRepositoryPort } from '../features/customers/application/ports/outbound/customer-repository.port.js';
import { ConversationRepositoryPort } from '../features/conversation/application/ports/outbound/conversation-repository.port.js';
import { MessageRepositoryPort } from '../features/conversation/application/ports/outbound/message-repository.port.js';
import { LlmClientPort } from '../features/conversation/application/ports/outbound/llm-client.port.js';
import { InboundEventRepositoryPort } from '../features/channels/messenger/application/ports/outbound/inbound-event-repository.port.js';
import { MediaDownloaderPort } from '../features/channels/messenger/application/ports/outbound/media-downloader.port.js';
import { ReturnRepositoryPort } from '../features/returns/application/ports/outbound/return-repository.port.js';
import { NotificationRepositoryPort } from '../features/notifications/application/ports/outbound/notification-repository.port.js';
import { SubmitPaymentProof } from '../features/orders/application/use-cases/submit-payment-proof.use-case.js';
import { ReviewPayment } from '../features/orders/application/use-cases/review-payment.use-case.js';
import { CancelOrder, DeliverOrder, ExpireUnpaidOrders, GetPaymentProof } from '../features/orders/application/use-cases/manage-order.use-cases.js';
import { ListReturns, RequestReturn, ResolveReturn } from '../features/returns/application/use-cases/return.use-cases.js';
import { DeliverNotifications } from '../features/notifications/application/use-cases/deliver-notifications.use-case.js';
import { createCancelOrderTool } from '../features/conversation/application/agent/tools/cancel-order.tool.js';
import { createRequestReturnTool } from '../features/conversation/application/agent/tools/request-return.tool.js';
import { PendingQuestionRepositoryPort } from '../features/knowledge/application/ports/outbound/pending-question-repository.port.js';
import { FaqRepositoryPort } from '../features/knowledge/application/ports/outbound/faq-repository.port.js';
import { VectorStorePort } from '../features/knowledge/application/ports/outbound/vector-store.port.js';
import { EmbedderPort } from '../features/knowledge/application/ports/outbound/embedder.port.js';
import { BusinessCalendarPort } from '../shared/application/ports/outbound/business-calendar.port.js';
import { ClockPort } from '../shared/application/ports/outbound/clock.port.js';
import { LoggerPort } from '../shared/application/ports/outbound/logger.port.js';
import { SearchKnowledge } from '../features/knowledge/application/use-cases/search-knowledge.use-case.js';
import { ResolveProducts } from '../features/knowledge/application/use-cases/resolve-products.use-case.js';
import { SyncKnowledge } from '../features/knowledge/application/use-cases/sync-knowledge.use-case.js';
import { RegisterUnansweredQuestion } from '../features/knowledge/application/use-cases/register-unanswered-question.use-case.js';
import { CheckAvailability } from '../features/catalog/application/use-cases/check-availability.use-case.js';
import { PrepareOrder } from '../features/orders/application/use-cases/prepare-order.use-case.js';
import { CreateOrder } from '../features/orders/application/use-cases/create-order.use-case.js';
import { RegisterContact } from '../features/customers/application/use-cases/register-contact.use-case.js';
import { UpdateCustomerDetails } from '../features/customers/application/use-cases/update-customer-details.use-case.js';
import { AgentRunner } from '../features/conversation/application/agent/agent-runner.js';
import { createSearchKnowledgeTool } from '../features/conversation/application/agent/tools/search-knowledge.tool.js';
import { createCheckAvailabilityTool } from '../features/conversation/application/agent/tools/check-availability.tool.js';
import { createSetOrderItemsTool } from '../features/conversation/application/agent/tools/set-order-items.tool.js';
import { createSaveCustomerDetailsTool } from '../features/conversation/application/agent/tools/save-customer-details.tool.js';
import { createCreateOrderTool } from '../features/conversation/application/agent/tools/create-order.tool.js';
import { createRegisterUnansweredQuestionTool } from '../features/conversation/application/agent/tools/register-unanswered-question.tool.js';
import { ProcessIncomingMessage } from '../features/conversation/application/use-cases/process-incoming-message.use-case.js';

import { ChannelSenderPort } from '../features/conversation/application/ports/outbound/channel-sender.port.js';
import { GetConversationHistory } from '../features/conversation/application/use-cases/get-conversation-history.use-case.js';
import { GetOrderByCode } from '../features/orders/application/use-cases/get-order-by-code.use-case.js';
import { ListPendingQuestions } from '../features/knowledge/application/use-cases/list-pending-questions.use-case.js';
import { HandleMessengerEvent } from '../features/channels/messenger/application/use-cases/handle-messenger-event.use-case.js';

import { ListCatalog } from '../features/catalog/application/use-cases/list-catalog.use-case.js';
import { ListCustomerOrders } from '../features/orders/application/use-cases/list-customer-orders.use-case.js';
import { createListCatalogTool } from '../features/conversation/application/agent/tools/list-catalog.tool.js';
import { createClearOrderTool } from '../features/conversation/application/agent/tools/clear-order.tool.js';
import { createGetMyOrdersTool } from '../features/conversation/application/agent/tools/get-my-orders.tool.js';

function withoutTrailingPeriods(text) {
  let end = text.length;
  while (end > 0 && (text[end - 1] === '.' || text[end - 1].trim() === '')) end -= 1;
  return text.slice(0, end);
}

function describePayment(custom, expiryHours) {
  const method = withoutTrailingPeriods((custom || 'realiza el pago por uno de nuestros medios de pago').trim());
  const proof = /captura/i.test(method) ? '' : ' Luego envía aquí la foto de tu captura de pago.';
  const deadline = `Si no la recibimos en ${expiryHours} ${expiryHours === 1 ? 'hora' : 'horas'}, tu pedido se cancelará automáticamente por falta de pago.`;
  return `Tu pedido está en proceso. Para registrarlo, ${method}.${proof} ${deadline}`;
}

export function buildApplication({ adapters, settings }) {
  const products = ProductRepositoryPort.assert(adapters.products);
  const orders = OrderRepositoryPort.assert(adapters.orders);
  const customers = CustomerRepositoryPort.assert(adapters.customers);
  const conversations = ConversationRepositoryPort.assert(adapters.conversations);
  const messages = MessageRepositoryPort.assert(adapters.messages);
  const inboundEvents = InboundEventRepositoryPort.assert(adapters.inboundEvents);
  const returns = ReturnRepositoryPort.assert(adapters.returns);
  const notifications = NotificationRepositoryPort.assert(adapters.notifications);
  const channelSender = adapters.channelSender ? ChannelSenderPort.assert(adapters.channelSender) : null;
  const paymentExpiryHours = settings.paymentExpiryHours ?? 2;
  const paymentInstructions = describePayment(settings.paymentInstructions, paymentExpiryHours);
  const pendingQuestions = PendingQuestionRepositoryPort.assert(adapters.pendingQuestions);
  const faqs = FaqRepositoryPort.assert(adapters.faqs);
  const calendar = BusinessCalendarPort.assert(adapters.calendar);
  const vectorStore = VectorStorePort.assert(adapters.vectorStore);
  const embedder = EmbedderPort.assert(adapters.embedder);
  const llmClient = LlmClientPort.assert(adapters.llmClient);
  const clock = ClockPort.assert(adapters.clock);
  const logger = LoggerPort.assert(adapters.logger);

  const searchKnowledge = new SearchKnowledge({ vectorStore, embedder, faqRepository: faqs, productRepository: products, logger, scoreThreshold: settings.scoreThreshold });
  const resolveProducts = new ResolveProducts({ vectorStore, embedder, productRepository: products, logger, scoreThreshold: settings.productScoreThreshold ?? settings.scoreThreshold });
  const syncKnowledge = new SyncKnowledge({ faqRepository: faqs, productRepository: products, vectorStore, embedder, logger });
  const registerUnansweredQuestion = new RegisterUnansweredQuestion({ pendingQuestionRepository: pendingQuestions, logger });
  const checkAvailability = new CheckAvailability({ productRepository: products, resolveProducts });
  const prepareOrder = new PrepareOrder({ productRepository: products });
  const createOrder = new CreateOrder({ orderRepository: orders, businessCalendar: calendar, clock, logger, paymentInstructions });
  const submitPaymentProof = new SubmitPaymentProof({ orderRepository: orders, logger });
  const cancelOrder = new CancelOrder({ orderRepository: orders, logger });
  const requestReturn = new RequestReturn({ returnRepository: returns, logger, windowDays: settings.returnWindowDays ?? 7 });
  const expireUnpaidOrders = new ExpireUnpaidOrders({ orderRepository: orders, logger, expiryHours: paymentExpiryHours });
  const deliverNotifications = new DeliverNotifications({ notificationRepository: notifications, channelSender, logger });
  const registerContact = new RegisterContact({ customerRepository: customers, conversationRepository: conversations });
  const updateCustomerDetails = new UpdateCustomerDetails({ customerRepository: customers });

  const listCatalog = new ListCatalog({ productRepository: products });
  const listCustomerOrders = new ListCustomerOrders({ orderRepository: orders });


  const tools = [
    createListCatalogTool({ listCatalog }),
    createCancelOrderTool({ cancelOrder }),
    createRequestReturnTool({ requestReturn }),
    createClearOrderTool(),
    createGetMyOrdersTool({ listCustomerOrders }),
    createSearchKnowledgeTool({ searchKnowledge }),
    createCheckAvailabilityTool({ checkAvailability }),
    createSetOrderItemsTool({ prepareOrder }),
    createSaveCustomerDetailsTool({ updateCustomerDetails }),
    createCreateOrderTool({ createOrder }),
    createRegisterUnansweredQuestionTool({ registerUnansweredQuestion })
  ];
  const agentRunner = new AgentRunner({ llmClient, tools, maxIterations: settings.agentMaxIterations, logger });

  const processIncomingMessage = new ProcessIncomingMessage({
    registerContact,
    customerRepository: customers,
    conversationRepository: conversations,
    messageRepository: messages,
    agentRunner,
    registerUnansweredQuestion,
    submitPaymentProof,
    businessCalendar: calendar,
    clock,
    logger,
    historyLimit: settings.historyLimit
  });

  const queries = {
    getConversationHistory: new GetConversationHistory({ messageRepository: messages }),
    getOrderByCode: new GetOrderByCode({ orderRepository: orders }),
    getPaymentProof: new GetPaymentProof({ orderRepository: orders }),
    listReturns: new ListReturns({ returnRepository: returns }),
    listPendingQuestions: new ListPendingQuestions({ pendingQuestionRepository: pendingQuestions })
  };
  const handleMessengerEvent = channelSender
    ? new HandleMessengerEvent({ inboundEventRepository: inboundEvents, processIncomingMessage, channelSender, mediaDownloader: MediaDownloaderPort.assert(adapters.mediaDownloader), logger })
    : null;
  const commands = {
    reviewPayment: new ReviewPayment({ orderRepository: orders, logger }),
    deliverOrder: new DeliverOrder({ orderRepository: orders }),
    cancelOrder,
    resolveReturn: new ResolveReturn({ returnRepository: returns, logger })
  };

  return {
    processIncomingMessage,
    queries,
    commands,
    jobs: { expireUnpaidOrders, deliverNotifications },
    handleMessengerEvent,
    syncKnowledge,
    searchKnowledge,
    checkAvailability,
    tools,
    repositories: { products, orders, customers, conversations, messages, inboundEvents, returns, notifications, pendingQuestions, faqs, calendar }
  };
}
