import { Router } from 'express';

function withTimeout(promise, milliseconds) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Tiempo de espera agotado')), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createHealthRoutes({ readiness, logger, timeoutMs = 3000 }) {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  router.get('/ready', async (req, res) => {
    const entries = await Promise.all(Object.entries(readiness).map(async ([name, check]) => {
      try {
        await withTimeout(Promise.resolve().then(check), timeoutMs);
        return [name, 'ok'];
      } catch (error) {
        logger.warn({ err: error, dependency: name, requestId: req.id }, 'dependencia no disponible');
        return [name, 'error'];
      }
    }));
    const ready = entries.every(([, state]) => state === 'ok');
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'error', checks: Object.fromEntries(entries) });
  });
  return router;
}
