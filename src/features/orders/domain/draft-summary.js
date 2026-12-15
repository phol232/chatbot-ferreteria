import { formatPen } from '../../../shared/domain/money.js';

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
