import { Router } from 'express';
import { z } from '../../../../../shared/application/validation.js';
import { validate } from '../../../../../shared/adapters/inbound/http/middlewares/validate.js';

export function createOrderRoutes({ getOrderByCode }) {
  const router = Router();
  router.get('/orders/:code', validate({ params: z.object({ code: z.string().regex(/^PED-\d{6}-[0-9A-F]{4}$/) }) }), async (req, res) => {
    res.json(await getOrderByCode.execute(req.validated.params));
  });
  return router;
}
