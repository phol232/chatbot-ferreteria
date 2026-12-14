import { toCents } from '../../../shared/domain/money.js';

export function createProduct({ id, sku, name, description, price, priceCents, stock, unit, contentHash = null }) {
  return Object.freeze({
    id: Number(id),
    sku,
    name,
    description,
    unit,
    priceCents: priceCents ?? toCents(price),
    stock: Number(stock),
    contentHash
  });
}

export function productKnowledgeText(product) {
  return `${product.name}. ${product.description} Se vende por ${product.unit}.`;
}
