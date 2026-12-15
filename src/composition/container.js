import { buildApplication } from './build-application.js';
import { createMysqlPool } from '../shared/adapters/outbound/mysql/pool.js';
import { MysqlRoutines } from '../shared/adapters/outbound/mysql/call-procedure.js';
import { MysqlBusinessCalendar } from '../shared/adapters/outbound/mysql/mysql-business-calendar.js';
import { MysqlProductRepository } from '../features/catalog/adapters/outbound/mysql/mysql-product.repository.js';
import { MysqlOrderRepository } from '../features/orders/adapters/outbound/mysql/mysql-order.repository.js';
import { MysqlCustomerRepository } from '../features/customers/adapters/outbound/mysql/mysql-customer.repository.js';
import { MysqlConversationRepository } from '../features/conversation/adapters/outbound/mysql/mysql-conversation.repository.js';
import { MysqlMessageRepository } from '../features/conversation/adapters/outbound/mysql/mysql-message.repository.js';
import { MysqlFaqRepository } from '../features/knowledge/adapters/outbound/mysql/mysql-faq.repository.js';
import { MysqlPendingQuestionRepository } from '../features/knowledge/adapters/outbound/mysql/mysql-pending-question.repository.js';
import { MysqlInboundEventRepository } from '../features/channels/messenger/adapters/outbound/mysql/mysql-inbound-event.repository.js';
import { MAX_PROOF_BYTES } from '../features/orders/domain/payment-proof.js';
import { MetaMediaDownloader } from '../features/channels/messenger/adapters/outbound/meta-media.downloader.js';
import { MysqlReturnRepository } from '../features/returns/adapters/outbound/mysql/mysql-return.repository.js';
import { MysqlNotificationRepository } from '../features/notifications/adapters/outbound/mysql/mysql-notification.repository.js';
import { createQdrantClient } from '../shared/adapters/outbound/qdrant/client.js';
import { QdrantVectorStore } from '../features/knowledge/adapters/outbound/qdrant/qdrant.vector-store.js';
import { createOpenAIClient } from '../shared/adapters/outbound/openai/client.js';
import { OpenAIEmbedder } from '../features/knowledge/adapters/outbound/openai/openai.embedder.js';
import { OpenAILlmClient } from '../features/conversation/adapters/outbound/openai/openai-llm.client.js';
import { GraphApiSender } from '../features/channels/messenger/adapters/outbound/graph-api.sender.js';
import { SystemClock } from '../shared/adapters/outbound/lima.clock.js';
import { createPinoLogger } from '../shared/adapters/outbound/pino.logger.js';

function mysqlDatabase({ mysql }) {
  const pool = createMysqlPool(mysql);
  const lockPool = createMysqlPool({ ...mysql, poolSize: mysql.lockPoolSize });
  const routines = new MysqlRoutines(pool);
  const products = new MysqlProductRepository(routines);
  return {
    repositories: {
      products,
      orders: new MysqlOrderRepository(routines, { productRepository: products }),
      customers: new MysqlCustomerRepository(routines),
      conversations: new MysqlConversationRepository(routines, { lockPool }),
      messages: new MysqlMessageRepository(routines),
      faqs: new MysqlFaqRepository(routines),
      pendingQuestions: new MysqlPendingQuestionRepository(routines),
      inboundEvents: new MysqlInboundEventRepository(routines),
      returns: new MysqlReturnRepository(routines),
      notifications: new MysqlNotificationRepository(routines),
      calendar: new MysqlBusinessCalendar(routines)
    },
    async ping() {
      const connection = await pool.getConnection();
      try {
        await connection.ping();
      } finally {
        connection.release();
      }
    },
    async close() {
      await Promise.all([pool.end(), lockPool.end()]);
    }
  };
}

function qdrantVectors({ qdrant, openai }) {
  const vectorStore = new QdrantVectorStore({ client: createQdrantClient(qdrant), collection: qdrant.collection, dimensions: openai.embeddingDimensions });
  return { vectorStore, ping: () => vectorStore.ping() };
}

function openaiModels({ openai }) {
  const client = createOpenAIClient({ apiKey: openai.apiKey });
  return {
    embedder: new OpenAIEmbedder({ client, model: openai.embeddingModel, dimensions: openai.embeddingDimensions }),
    llmClient: new OpenAILlmClient({ client, model: openai.model })
  };
}

const DATABASE_DRIVERS = Object.freeze({ mysql: mysqlDatabase });
const VECTOR_DRIVERS = Object.freeze({ qdrant: qdrantVectors });
const LLM_DRIVERS = Object.freeze({ openai: openaiModels });

function pick(drivers, name, kind) {
  const driver = drivers[name];
  if (!driver) throw new Error(`Driver de ${kind} no soportado: ${name}`);
  return driver;
}

export function createContainer(config, { logger } = {}) {
  const log = logger ?? createPinoLogger({ level: config.app.logLevel, pretty: config.app.env === 'development' });
  const database = pick(DATABASE_DRIVERS, config.mysql.driver, 'base de datos')(config);
  const vectors = pick(VECTOR_DRIVERS, config.qdrant.driver, 'vectores')(config);
  const models = pick(LLM_DRIVERS, config.openai.driver, 'modelo')(config);

  const channelSender = config.meta.enabled
    ? new GraphApiSender({ pageAccessToken: config.meta.pageAccessToken, graphApiVersion: config.meta.graphApiVersion, logger: log })
    : null;

  const application = buildApplication({
    adapters: {
      ...database.repositories,
      vectorStore: vectors.vectorStore,
      embedder: models.embedder,
      llmClient: models.llmClient,
      channelSender,
      mediaDownloader: new MetaMediaDownloader({ maxBytes: MAX_PROOF_BYTES }),
      clock: new SystemClock({ timeZone: config.app.businessTimeZone }),
      logger: log
    },
    settings: {
      scoreThreshold: config.qdrant.scoreThreshold,
      productScoreThreshold: config.qdrant.productScoreThreshold,
      historyLimit: config.app.historyLimit,
      paymentInstructions: config.orders.paymentInstructions,
      paymentExpiryHours: config.orders.paymentExpiryHours,
      returnWindowDays: config.orders.returnWindowDays,
      agentMaxIterations: config.app.agentMaxIterations
    }
  });

  return {
    ...application,
    logger: log,
    channelSender,
    readiness: { mysql: () => database.ping(), qdrant: () => vectors.ping() },
    async close() {
      await database.close();
    }
  };
}
