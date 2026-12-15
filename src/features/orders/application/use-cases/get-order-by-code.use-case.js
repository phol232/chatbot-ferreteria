import { NotFoundError } from '../../../../shared/domain/errors.js';
import { formatPen } from '../../../../shared/domain/money.js';

export class GetOrderByCode {
  constructor({ orderRepository }) {
    this.orderRepository = orderRepository;
  }

  async execute({ code }) {
    const order = await this.orderRepository.findByCode(code);
    if (!order) throw new NotFoundError('pedido', 'No se encontró el pedido');
    return {
      code: order.code,
      status: order.status,
      total: formatPen(order.totalCents),
      contact: order.contact,
      items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unit: item.unit, unitPrice: formatPen(item.unitPriceCents), subtotal: formatPen(item.subtotalCents) })),
      createdAt: order.createdAt,
      deliveredAt: order.deliveredAt
    };
  }
}
