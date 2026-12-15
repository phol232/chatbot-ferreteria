import { multiply, sum, toCents } from '../../../shared/domain/money.js';
import { DomainError } from '../../../shared/domain/errors.js';
import { normalizeOrderItems } from './order-policy.js';

function freezeLine({ productId, sku, name, unit, unitPriceCents, quantity }) {
  return Object.freeze({
    productId: Number(productId),
    sku,
    name,
    unit,
    unitPriceCents,
    quantity,
    subtotalCents: multiply(unitPriceCents, quantity)
  });
}

export class OrderDraft {
  #items;

  constructor(items = []) {
    this.#items = Object.freeze(items.length === 0 ? [] : normalizeOrderItems(items).map(freezeLine));
    Object.freeze(this);
  }

  static empty() {
    return new OrderDraft();
  }

  static fromJSON(json) {
    return new OrderDraft(Array.isArray(json?.items) ? json.items : []);
  }

  get items() {
    return this.#items;
  }

  get isEmpty() {
    return this.#items.length === 0;
  }

  get totalCents() {
    return sum(this.#items.map((line) => line.subtotalCents));
  }

  withItems(lines) {
    return new OrderDraft(lines);
  }

  addItem(line) {
    return new OrderDraft([...this.#items, line]);
  }

  removeItem(productId) {
    return new OrderDraft(this.#items.filter((line) => line.productId !== Number(productId)));
  }

  changeQuantity(productId, quantity) {
    if (!this.#items.some((line) => line.productId === Number(productId))) {
      throw new DomainError('ITEM_NOT_IN_ORDER', 'El producto no forma parte del pedido', { productId });
    }
    return new OrderDraft(this.#items.map((line) => (line.productId === Number(productId) ? { ...line, quantity } : line)));
  }

  toOrderItems() {
    return this.#items.map(({ productId, quantity }) => ({ productId, quantity }));
  }

  toJSON() {
    return {
      items: this.#items.map(({ productId, sku, name, unit, unitPriceCents, quantity }) => ({ productId, sku, name, unit, unitPriceCents, quantity }))
    };
  }
}

export function createPlacedOrder({ id, code, customerId, fullName, phone, address, status, total, totalCents, createdAt, deliveredAt = null, recipient = null, items = [] }) {
  return Object.freeze({
    id: Number(id),
    code,
    customerId: Number(customerId),
    contact: Object.freeze({ fullName, phone, address }),
    status,
    totalCents: totalCents ?? toCents(total),
    createdAt: createdAt instanceof Date ? createdAt : new Date(createdAt),
    deliveredAt: deliveredAt === null ? null : new Date(deliveredAt),
    recipient: recipient === null ? null : Object.freeze({ ...recipient }),
    items: Object.freeze(items.map((item) => Object.freeze({
      productId: Number(item.productId),
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantity: Number(item.quantity),
      unitPriceCents: item.unitPriceCents ?? toCents(item.unitPrice),
      subtotalCents: item.subtotalCents ?? toCents(item.subtotal)
    })))
  });
}
