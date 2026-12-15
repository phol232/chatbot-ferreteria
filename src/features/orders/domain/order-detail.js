import { formatPen } from '../../../shared/domain/money.js';

export function describeOrder(order) {
  return [
    `Código: ${order.code}`,
    ...order.items.map((item) => `• ${item.quantity} ${item.unit} de ${item.name}: ${formatPen(item.subtotalCents)}`),
    `Total: ${formatPen(order.totalCents)}`,
    `Nombre: ${order.contact.fullName}`,
    `Celular: ${order.contact.phone}`,
    `Dirección de entrega: ${order.contact.address}`
  ].join('\n');
}
