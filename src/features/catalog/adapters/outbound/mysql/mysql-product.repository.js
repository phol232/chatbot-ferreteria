import { createProduct } from '../../../domain/product.js';
import { createAvailabilityLine } from '../../../domain/availability.js';
import { toCents } from '../../../../../shared/domain/money.js';

function toProduct(row) {
  return createProduct({ id: row.id, sku: row.sku, name: row.name, description: row.description, price: row.price, stock: row.stock, unit: row.unit, contentHash: row.content_hash ?? null });
}

export function toAvailabilityLine(row) {
  return createAvailabilityLine({
    productId: row.product_id,
    sku: row.sku,
    name: row.name,
    unit: row.unit,
    priceCents: row.price == null ? null : toCents(row.price),
    requested: row.requested,
    stock: row.stock,
    found: row.found
  });
}

export class MysqlProductRepository {
  constructor(routines) {
    this.routines = routines;
  }

  async listActive() {
    return (await this.routines.callOne('sp_products_list_active')).map(toProduct);
  }

  async checkAvailability(items) {
    const payload = JSON.stringify(items.map(({ productId, quantity }) => ({ product_id: Number(productId), quantity })));
    return (await this.routines.callOne('sp_product_check_availability', [payload])).map(toAvailabilityLine);
  }

  async search(query, limit = 5) {
    return (await this.routines.callOne('sp_products_search', [query, limit])).map((row) => ({ ...toProduct(row), score: Number(row.score) }));
  }
}
