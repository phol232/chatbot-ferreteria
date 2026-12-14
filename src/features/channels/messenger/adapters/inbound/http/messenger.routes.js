import express, { Router } from 'express';
import { createMessengerController } from './messenger.controller.js';

export function createMessengerRoutes(dependencies) {
  const controller = createMessengerController(dependencies);
  const router = Router();
  router.get('/', controller.verify);
  router.post('/', express.raw({ type: 'application/json', limit: '256kb' }), controller.receive);
  return router;
}
