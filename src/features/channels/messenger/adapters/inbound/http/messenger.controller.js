import { isValidSignature } from './verify-signature.js';
import { mapWebhookEvents } from './webhook-event.mapper.js';
import { UnauthorizedError, ValidationError, AppError } from '../../../../../../shared/domain/errors.js';

export function createMessengerController({ dispatcher, verifyToken, appSecret }) {
  return {
    verify(req, res) {
      const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
      if (mode !== 'subscribe' || token !== verifyToken || typeof challenge !== 'string') {
        throw new AppError('FORBIDDEN', 'No se pudo verificar el webhook', { status: 403 });
      }
      res.type('text/plain').send(challenge);
    },

    receive(req, res) {
      if (!isValidSignature({ rawBody: req.body, header: req.get('x-hub-signature-256'), appSecret })) {
        throw new UnauthorizedError('La firma del webhook no es válida');
      }
      let body;
      try {
        body = JSON.parse(req.body.toString('utf8'));
      } catch {
        throw new ValidationError('El cuerpo del webhook no es un JSON válido');
      }
      const events = mapWebhookEvents(body);
      res.status(200).type('text/plain').send('EVENT_RECEIVED');
      for (const event of events) {
        dispatcher.dispatch({ ...event, requestId: req.id });
      }
    }
  };
}
