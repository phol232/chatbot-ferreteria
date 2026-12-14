import { formatPen } from '../../../../shared/domain/money.js';

function describeProduct(line) {
  return { productId: line.productId, name: line.name, unit: line.unit, price: formatPen(line.priceCents), stock: line.stock };
}

export class CheckAvailability {
  constructor({ productRepository, resolveProducts }) {
    this.productRepository = productRepository;
    this.resolveProducts = resolveProducts;
  }

  async execute(items) {
    const resolutions = await this.resolveProducts.execute(items.map((item) => item.query));
    const candidateIds = [...new Set(resolutions.flatMap((resolution) => resolution.candidates.map((candidate) => candidate.productId)))];
    const stock = new Map(
      candidateIds.length === 0
        ? []
        : (await this.productRepository.checkAvailability(candidateIds.map((productId) => ({ productId, quantity: 1 })))).map((line) => [line.productId, line])
    );
    return items.map((item, index) => {
      const candidates = resolutions[index].candidates.filter((candidate) => stock.get(candidate.productId)?.found);
      if (candidates.length === 0) {
        return { query: item.query, quantity: item.quantity, status: 'not_in_catalog', product: null, alternatives: [] };
      }
      const [best, ...others] = candidates.map((candidate) => stock.get(candidate.productId));
      const enough = best.stock >= item.quantity;
      return {
        query: item.query,
        quantity: item.quantity,
        status: enough ? 'available' : best.stock > 0 ? 'insufficient_stock' : 'out_of_stock',
        product: describeProduct(best),
        missing: enough ? 0 : item.quantity - best.stock,
        alternatives: others.map(describeProduct)
      };
    });
  }
}
