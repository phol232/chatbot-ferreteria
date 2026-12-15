import { formatPen } from '../../../../shared/domain/money.js';
import { ORDER_STATUS_LABELS } from '../../domain/order-status.js';
import { describeLocalDateTime, toLocalDateTime } from '../../../../shared/application/local-datetime.js';

export class ListCustomerOrders {
  constructor({ orderRepository, timeZone = 'America/Lima' }) {
    this.orderRepository = orderRepository;
    this.timeZone = timeZone;
  }

  async execute({ customerId, limit = 3 }) {
    const orders = await this.orderRepository.listByCustomer(customerId, limit);
    return orders.map((order) => ({
      code: order.code,
      status: ORDER_STATUS_LABELS[order.status] ?? order.status,
      total: formatPen(order.totalCents),
      registeredAt: describeLocalDateTime(toLocalDateTime(order.createdAt, this.timeZone)),
      deliveryAddress: order.contact.address,
      items: order.items.map((item) => ({ productId: item.productId, name: item.name, quantity: item.quantity, unit: item.unit }))
    }));
  }
}
