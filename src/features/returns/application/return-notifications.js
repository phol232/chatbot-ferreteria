import { buildNotifications } from '../../notifications/domain/notification.js';

export function returnResolvedNotifications(request, { approved, note }) {
  return buildNotifications({
    recipient: { channel: request.channel, externalId: request.externalId },
    subject: `Devolución ${request.code} ${approved ? 'aprobada' : 'rechazada'}`,
    body: `Tu devolución ${request.code} del pedido ${request.orderCode} fue ${approved ? 'aprobada' : 'rechazada'}${note ? `: ${note}` : ''}.`
  });
}
