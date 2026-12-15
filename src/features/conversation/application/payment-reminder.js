import { ORDER_STATUS_LABELS } from '../../orders/domain/order-status.js';

const MENTIONS_PROOF = /captura/i;

export function withPaymentReminder(reply, { placedOrder, toolEvents }) {
  if (MENTIONS_PROOF.test(reply) || toolEvents.some((event) => event.name === 'cancel_order' && event.ok)) return reply;
  if (placedOrder) return `${reply}\n\n${placedOrder.payment.instructions}`;
  const pending = toolEvents
    .filter((event) => event.name === 'get_my_orders' && event.ok)
    .flatMap((event) => event.result.orders)
    .find((order) => order.status === ORDER_STATUS_LABELS.pending_payment);
  return pending ? `${reply}\n\nEse pedido sigue en proceso: envía aquí la foto de tu captura de pago para registrarlo.` : reply;
}
