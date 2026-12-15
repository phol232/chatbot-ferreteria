import express, { Router } from 'express';
import { z } from '../../../../../shared/application/validation.js';
import { validate } from '../../../../../shared/adapters/inbound/http/middlewares/validate.js';

const params = z.object({ code: z.string().regex(/^PED-\d{6}-[0-9A-F]{4}$/) });
const review = z.object({ approved: z.boolean(), reason: z.string().trim().max(300).optional() });

export function createOrderRoutes({ getOrderByCode, getPaymentProof, reviewPayment, deliverOrder, cancelOrder }) {
  const router = Router();
  router.get('/orders/:code', validate({ params }), async (req, res) => {
    res.json(await getOrderByCode.execute(req.validated.params));
  });
  router.get('/orders/:code/payment-proof', validate({ params }), async (req, res) => {
    res.json(await getPaymentProof.execute(req.validated.params));
  });
  router.post('/orders/:code/payment-review', express.json({ limit: '16kb' }), validate({ params, body: review }), async (req, res) => {
    res.json(await reviewPayment.execute({ ...req.validated.params, ...req.validated.body }));
  });
  router.post('/orders/:code/delivery', validate({ params }), async (req, res) => {
    res.json(await deliverOrder.execute(req.validated.params));
  });
  router.post('/orders/:code/cancellation', validate({ params }), async (req, res) => {
    res.json(await cancelOrder.execute(req.validated.params));
  });
  return router;
}
