import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createContainer } from '../composition/container.js';

const SHUTDOWN_TIMEOUT_MS = 20_000;

const config = loadConfig();
const container = createContainer(config);
const { logger } = container;
const app = createApp({ config, container });

const server = app.listen(config.app.port, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'no se pudo iniciar el servidor');
    process.exit(1);
  }
  logger.info({ port: config.app.port }, 'servidor iniciado');
  app.locals.start();
});

let closing = false;

async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'cerrando el servidor');
  setTimeout(() => {
    logger.error({}, 'cierre forzado por tiempo de espera');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
  const closed = new Promise((resolve) => server.close(resolve));
  server.closeIdleConnections();
  await closed;
  await app.locals.stop();
  await container.close();
  process.exit(0);
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => shutdown(signal));
}

process.on('unhandledRejection', (error) => {
  logger.error({ err: error }, 'promesa rechazada sin manejar');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'excepción no capturada');
  process.exit(1);
});
