import { DomainError } from '../../../shared/domain/errors.js';

export const ORDER_LIMITS = Object.freeze({ maxLines: 20, maxQuantityPerLine: 500 });

export function assertValidQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new DomainError('INVALID_QUANTITY', 'Quantities must be positive whole numbers', { quantity });
  }
  if (quantity > ORDER_LIMITS.maxQuantityPerLine) {
    throw new DomainError('QUANTITY_TOO_LARGE', `A line cannot exceed ${ORDER_LIMITS.maxQuantityPerLine} units`, { quantity });
  }
}

export function normalizeOrderItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new DomainError('EMPTY_ORDER', 'An order needs at least one product');
  }
  const merged = new Map();
  for (const item of items) {
    const productId = Number(item.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new DomainError('INVALID_PRODUCT', 'Every item needs a valid product', { productId: item.productId });
    }
    const quantity = (merged.get(productId)?.quantity ?? 0) + item.quantity;
    assertValidQuantity(item.quantity);
    assertValidQuantity(quantity);
    merged.set(productId, { ...merged.get(productId), ...item, productId, quantity });
  }
  if (merged.size > ORDER_LIMITS.maxLines) {
    throw new DomainError('TOO_MANY_LINES', `An order cannot have more than ${ORDER_LIMITS.maxLines} different products`);
  }
  return [...merged.values()];
}
