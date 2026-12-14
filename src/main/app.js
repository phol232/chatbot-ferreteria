import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { requestId } from '../shared/adapters/inbound/http/middlewares/request-id.js';
import { requireApiKey } from '../shared/adapters/inbound/http/middlewares/api-key.js';
import { notFound } from '../shared/adapters/inbound/http/middlewares/not-found.js';
import { errorHandler } from '../shared/adapters/inbound/http/middlewares/error-handler.js';
import { createHealthRoutes } from '../features/health/adapters/inbound/http/health.routes.js';
import { createChatRoutes } from '../features/conversation/adapters/inbound/http/chat.routes.js';
import { createOrderRoutes } from '../features/orders/adapters/inbound/http/order.routes.js';
import { createPendingQuestionRoutes } from '../features/knowledge/adapters/inbound/http/pending-question.routes.js';
import { createMessengerRoutes } from '../features/channels/messenger/adapters/inbound/http/messenger.routes.js';
import { EventDispatcher } from '../features/channels/messenger/adapters/inbound/http/event-dispatcher.js';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));

function requestLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.id,
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/ready' },
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
      res: (res) => ({ status: res.statusCode })
    },
    customSuccessMessage: () => 'solicitud atendida',
    customErrorMessage: () => 'solicitud con error'
  });
}

export function createApp({ config, container }) {
  const { logger } = container;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.app.trustProxyHops);
  app.use(requestId);
  if (typeof logger.child === 'function' && typeof logger.levels === 'object') {
    app.use(requestLogger(logger));
  }
  app.use(helmet());
  app.use(createHealthRoutes({ readiness: container.readiness, logger }));

  let dispatcher = null;
  if (container.handleMessengerEvent && config.meta.enabled) {
    dispatcher = new EventDispatcher({ handler: container.handleMessengerEvent, logger });
    app.use('/webhook', createMessengerRoutes({ dispatcher, verifyToken: config.meta.verifyToken, appSecret: config.meta.appSecret }));
  } else {
    logger.warn({}, 'Messenger no está configurado: el webhook queda deshabilitado');
  }

  const api = Router();
  api.use(rateLimit({
    windowMs: 60_000,
    limit: config.app.rateLimitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes. Inténtalo en un minuto.', requestId: req.id } });
    }
  }));
  api.use(requireApiKey(config.app.apiKey));
  api.use(createChatRoutes({ processIncomingMessage: container.processIncomingMessage, getConversationHistory: container.queries.getConversationHistory }));
  api.use(createOrderRoutes({ getOrderByCode: container.queries.getOrderByCode }));
  api.use(createPendingQuestionRoutes({ listPendingQuestions: container.queries.listPendingQuestions }));
  app.use('/api/v1', api);

  app.use(express.static(PUBLIC_DIR, { index: false }));
  app.use(notFound);
  app.use(errorHandler(logger));

  app.locals.drain = () => dispatcher?.drain() ?? Promise.resolve();
  return app;
}
