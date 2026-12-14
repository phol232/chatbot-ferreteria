import { DomainError } from '../../../shared/domain/errors.js';

export const ORDER_LIMITS = Object.freeze({ maxLines: 20, maxQuantityPerLine: 500 });

export function assertValidQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new DomainError('INVALID_QUANTITY', 'Las cantidades deben ser números enteros mayores que cero', { quantity });
  }
  if (quantity > ORDER_LIMITS.maxQuantityPerLine) {
    throw new DomainError('QUANTITY_TOO_LARGE', `Un producto no puede superar las ${ORDER_LIMITS.maxQuantityPerLine} unidades por pedido`, { quantity });
  }
}

export function normalizeOrderItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new DomainError('EMPTY_ORDER', 'El pedido debe tener al menos un producto');
  }
  const merged = new Map();
  for (const item of items) {
    const productId = Number(item.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new DomainError('INVALID_PRODUCT', 'Cada ítem debe tener un producto válido', { productId: item.productId });
    }
    const quantity = (merged.get(productId)?.quantity ?? 0) + item.quantity;
    assertValidQuantity(item.quantity);
    assertValidQuantity(quantity);
    merged.set(productId, { ...merged.get(productId), ...item, productId, quantity });
  }
  if (merged.size > ORDER_LIMITS.maxLines) {
    throw new DomainError('TOO_MANY_LINES', `Un pedido no puede tener más de ${ORDER_LIMITS.maxLines} productos distintos`);
  }
  return [...merged.values()];
}
