import { formatPen } from '../../../../shared/domain/money.js';

export class ListCatalog {
  constructor({ productRepository }) {
    this.productRepository = productRepository;
  }

  async execute() {
    const products = await this.productRepository.listActive();
    return products.map((product) => ({ productId: product.id, name: product.name, unit: product.unit, price: formatPen(product.priceCents), inStock: product.stock > 0 }));
  }
}
