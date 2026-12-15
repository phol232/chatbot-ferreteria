import express, { Router } from 'express';
import { z } from '../../../../../shared/application/validation.js';
import { validate } from '../../../../../shared/adapters/inbound/http/middlewares/validate.js';
import { createChatController } from './chat.controller.js';

const userId = z.string().trim().min(1).max(100);

const chatSchema = z
  .object({ userId, message: z.string().trim().min(1).max(2000).optional(), imageBase64: z.string().min(1).max(7_100_000).optional() })
  .refine((body) => body.message !== undefined || body.imageBase64 !== undefined, { message: 'Envía un mensaje o una imagen', path: ['message'] });

const historySchema = {
  params: z.object({ userId }),
  query: z.object({ channel: z.enum(['api', 'messenger']).default('api'), limit: z.coerce.number().int().min(1).max(200).default(50) })
};

export function createChatRoutes({ processIncomingMessage, getConversationHistory }) {
  const controller = createChatController({ processIncomingMessage, getConversationHistory });
  const router = Router();
  router.post('/chat', express.json({ limit: '8mb' }), validate({ body: chatSchema }), controller.chat);
  router.get('/conversations/:userId/messages', validate(historySchema), controller.history);
  return router;
}
