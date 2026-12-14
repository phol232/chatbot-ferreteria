import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OrderDraft } from '../../src/features/orders/domain/order.js';
import { normalizeOrderItems, ORDER_LIMITS } from '../../src/features/orders/domain/order-policy.js';
import { DomainError } from '../../src/shared/domain/errors.js';

const cement = { productId: 1, sku: 'CEM-PORT-I-42', name: 'Cemento Portland Tipo I', unit: 'bolsa', unitPriceCents: 2850 };
const bulb = { productId: 10, sku: 'FOC-LED-12W-E27', name: 'Foco LED 12W', unit: 'unidad', unitPriceCents: 790 };

describe('OrderDraft', () => {
  it('computes subtotals and total in cents', () => {
    const draft = OrderDraft.empty().addItem({ ...cement, quantity: 2 }).addItem({ ...bulb, quantity: 3 });
    assert.deepEqual(draft.items.map((line) => line.subtotalCents), [5700, 2370]);
    assert.equal(draft.totalCents, 8070);
  });

  it('is immutable', () => {
    const empty = OrderDraft.empty();
    const withCement = empty.addItem({ ...cement, quantity: 1 });
    assert.equal(empty.isEmpty, true);
    assert.equal(withCement.items.length, 1);
    assert.throws(() => {
      withCement.items.push({});
    }, TypeError);
    assert.throws(() => {
      withCement.items[0].quantity = 99;
    }, TypeError);
  });

  it('merges the same product, changes quantities and removes lines', () => {
    const draft = OrderDraft.empty().addItem({ ...cement, quantity: 2 }).addItem({ ...cement, quantity: 1 });
    assert.equal(draft.items.length, 1);
    assert.equal(draft.items[0].quantity, 3);
    assert.equal(draft.changeQuantity(1, 5).items[0].quantity, 5);
    assert.equal(draft.removeItem(1).isEmpty, true);
    assert.throws(() => draft.changeQuantity(99, 1), (error) => error.code === 'ITEM_NOT_IN_ORDER');
  });

  it('round trips through JSON', () => {
    const draft = OrderDraft.empty().addItem({ ...cement, quantity: 2 });
    const restored = OrderDraft.fromJSON(JSON.parse(JSON.stringify(draft)));
    assert.equal(restored.totalCents, 5700);
    assert.deepEqual(restored.toOrderItems(), [{ productId: 1, quantity: 2 }]);
  });
});

describe('order policy', () => {
  it('rejects empty orders, invalid quantities and products', () => {
    assert.throws(() => normalizeOrderItems([]), (error) => error instanceof DomainError && error.code === 'EMPTY_ORDER');
    assert.throws(() => normalizeOrderItems([{ productId: 1, quantity: 0 }]), (error) => error.code === 'INVALID_QUANTITY');
    assert.throws(() => normalizeOrderItems([{ productId: 1, quantity: 1.5 }]), (error) => error.code === 'INVALID_QUANTITY');
    assert.throws(() => normalizeOrderItems([{ productId: 'x', quantity: 1 }]), (error) => error.code === 'INVALID_PRODUCT');
  });

  it('enforces the limits per line and per order', () => {
    assert.throws(() => normalizeOrderItems([{ productId: 1, quantity: ORDER_LIMITS.maxQuantityPerLine + 1 }]), (error) => error.code === 'QUANTITY_TOO_LARGE');
    const tooMany = Array.from({ length: ORDER_LIMITS.maxLines + 1 }, (_, index) => ({ productId: index + 1, quantity: 1 }));
    assert.throws(() => normalizeOrderItems(tooMany), (error) => error.code === 'TOO_MANY_LINES');
  });
});
