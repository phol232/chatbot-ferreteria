import { buildNotifications } from '../../notifications/domain/notification.js';

export function paymentReviewNotifications(order, { approved, reason }) {
  if (approved) return [];
  return buildNotifications({
    recipient: order.recipient,
    body: `No pudimos validar el pago de tu pedido ${order.code}${reason ? `: ${reason}` : ''}. Envíanos una nueva foto de tu captura de pago por el chat para mantener tu pedido.`
  });
}
