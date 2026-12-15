import express, { Router } from 'express';
import { z } from '../../../../../shared/application/validation.js';
import { validate } from '../../../../../shared/adapters/inbound/http/middlewares/validate.js';

const query = z.object({ status: z.enum(['requested', 'approved', 'rejected']).optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });
const params = z.object({ code: z.string().regex(/^DEV-\d{6}-[0-9A-F]{4}$/) });
const body = z.object({ approved: z.boolean(), note: z.string().trim().max(500).optional(), restock: z.boolean().default(false) });

export function createReturnRoutes({ listReturns, resolveReturn }) {
  const router = Router();
  router.get('/returns', validate({ query }), async (req, res) => {
    res.json({ returns: await listReturns.execute(req.validated.query) });
  });
  router.post('/returns/:code/resolution', express.json({ limit: '16kb' }), validate({ params, body }), async (req, res) => {
    res.json(await resolveReturn.execute({ ...req.validated.params, ...req.validated.body }));
  });
  return router;
}
