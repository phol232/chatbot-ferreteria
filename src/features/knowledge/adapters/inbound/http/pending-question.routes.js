import { Router } from 'express';
import { z } from '../../../../../shared/application/validation.js';
import { validate } from '../../../../../shared/adapters/inbound/http/middlewares/validate.js';

const query = z.object({
  status: z.enum(['pending', 'answered']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50)
});

export function createPendingQuestionRoutes({ listPendingQuestions }) {
  const router = Router();
  router.get('/pending-questions', validate({ query }), async (req, res) => {
    const { status = null, limit } = req.validated.query;
    res.json({ questions: await listPendingQuestions.execute({ status, limit }) });
  });
  return router;
}
