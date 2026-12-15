import { createPlacedOrder } from '../../../domain/order.js';
import { DomainError, InsufficientStockError } from '../../../../../shared/domain/errors.js';
import { toJson } from '../../../../../shared/adapters/outbound/mysql/call-procedure.js';
import { toCents } from '../../../../../shared/domain/money.js';

function toOrder([header], items = [], [owner] = []) {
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
    deliveredAt: header.delivered_at,
    recipient: owner ? { channel: owner.channel, externalId: owner.external_id } : null,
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
  constructor(routines, { productRepository }) {
    this.routines = routines;
    this.productRepository = productRepository;
  }

  async create({ customerId, conversationId, draftId, contact, items, expectedTotalCents, notifications = [] }) {
    const payload = JSON.stringify(items.map(({ productId, quantity }) => ({ product_id: Number(productId), quantity })));
    try {
      const [header, lines] = await this.routines.call('sp_order_create', [
        customerId, conversationId, draftId, contact.fullName, contact.phone, contact.address, payload,
        expectedTotalCents == null ? null : (expectedTotalCents / 100).toFixed(2), toJson(notifications)
      ]);
      return toOrder(header, lines);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'INSUFFICIENT_STOCK') {
        throw new InsufficientStockError(await this.productRepository.checkAvailability(items));
      }
      throw error;
    }
  }

  async findByCode(code) {
    const [header, lines, owner] = await this.routines.call('sp_order_get_by_code', [code]);
    return toOrder(header, lines, owner);
  }

  async listByCustomer(customerId, limit = 10) {
    const rows = await this.routines.callOne('sp_order_by_customer_latest', [customerId, limit]);
    return Promise.all(rows.map((row) => this.findByCode(row.code)));
  }

  async cancel({ code, customerId = null }) {
    const [row] = await this.routines.callOne('sp_order_cancel', [code, customerId]);
    return { code: row.code, status: row.status };
  }

  async markDelivered(code) {
    const [row] = await this.routines.callOne('sp_order_mark_delivered', [code]);
    return { code: row.code, status: row.status };
  }

  async expireUnpaid(hours) {
    const [row] = await this.routines.callOne('sp_order_expire_unpaid', [hours]);
    return Number(row.expired);
  }

  async submitPaymentProof({ customerId = null, orderCode = null, proof, notifications = [] }) {
    const [row] = await this.routines.callOne('sp_payment_proof_submit', [customerId, orderCode, proof.mimeType, proof.base64, proof.sha256, toJson(notifications)]);
    return { code: row.code, status: row.status, totalCents: toCents(row.total) };
  }

  async latestPaymentProof(code) {
    const [row] = await this.routines.callOne('sp_payment_proof_latest', [code]);
    if (!row) return null;
    return { orderCode: row.code, mimeType: row.mime_type, imageBase64: row.image_base64, status: row.status, rejectionReason: row.rejection_reason, createdAt: row.created_at, reviewedAt: row.reviewed_at };
  }

  async reviewPayment({ code, approved, reason = null, notifications = [] }) {
    const [row] = await this.routines.callOne('sp_payment_review', [code, approved ? 1 : 0, reason, toJson(notifications)]);
    return { code: row.code, status: row.status };
  }
}
