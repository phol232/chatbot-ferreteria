import { InsufficientStockError } from '../../../../shared/domain/errors.js';
import { formatPen } from '../../../../shared/domain/money.js';
import { normalizeOrderItems } from '../../domain/order-policy.js';

export function summarizeDraft(draft) {
  return {
    items: draft.items.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: formatPen(line.unitPriceCents),
      subtotal: formatPen(line.subtotalCents)
    })),
    total: formatPen(draft.totalCents)
  };
}

export class PrepareOrder {
  constructor({ productRepository }) {
    this.productRepository = productRepository;
  }

  async execute({ draft, items }) {
    const normalized = normalizeOrderItems(items);
    const lines = await this.productRepository.checkAvailability(normalized);
    if (!lines.every((line) => line.available)) {
      throw new InsufficientStockError(lines.filter((line) => !line.available).map((line) => ({
        productId: line.productId,
        name: line.name,
        requested: line.requested,
        stock: line.stock,
        found: line.found
      })));
    }
    return draft.withItems(lines.map((line) => ({
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      unit: line.unit,
      unitPriceCents: line.priceCents,
      quantity: line.requested
    })));
  }
}
