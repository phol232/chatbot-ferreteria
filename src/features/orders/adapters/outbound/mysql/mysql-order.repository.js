import { createPlacedOrder } from '../../../domain/order.js';
import { DomainError, InsufficientStockError } from '../../../../../shared/domain/errors.js';
import { toAvailabilityLine } from '../../../../catalog/adapters/outbound/mysql/mysql-product.repository.js';

function toOrder([header], items = []) {
  if (!header) return null;
  return createPlacedOrder({
    id: header.id,
    code: header.code,
    customerId: header.customer_id,
    fullName: header.full_name,
    phone: header.phone,
    address: header.address,
    status: header.status,
    total: header.total,
    createdAt: header.created_at,
    items: items.map((item) => ({
      productId: item.product_id,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: item.unit_price,
      subtotal: item.subtotal
    }))
  });
}

export class MysqlOrderRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async create({ customerId, contact, items }) {
    const payload = JSON.stringify(items.map(({ productId, quantity }) => ({ product_id: Number(productId), quantity })));
    try {
      const [header, lines] = await this.routines.call('sp_order_create', [customerId, contact.fullName, contact.phone, contact.address, payload]);
      return toOrder(header, lines);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'INSUFFICIENT_STOCK') {
        const lines = (await this.routines.callOne('sp_product_check_availability', [payload])).map(toAvailabilityLine);
        throw new InsufficientStockError(lines);
      }
      if (error instanceof DomainError && error.code === 'MISSING_CUSTOMER_DETAILS') {
        throw new DomainError('MISSING_CUSTOMER_DETAILS', 'Se requieren el nombre completo, el celular y la dirección de entrega');
      }
      throw error;
    }
  }

  async findByCode(code) {
    const [header, lines] = await this.routines.call('sp_order_get_by_code', [code]);
    return toOrder(header, lines);
  }

  async listByCustomer(customerId, limit = 10) {
    const rows = await this.routines.callOne('sp_order_by_customer_latest', [customerId, limit]);
    return Promise.all(rows.map((row) => this.findByCode(row.code)));
  }
}
