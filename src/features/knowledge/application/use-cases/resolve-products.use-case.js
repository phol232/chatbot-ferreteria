import { KNOWLEDGE_TYPES } from '../knowledge-point.js';

export class ResolveProducts {
  constructor({ vectorStore, embedder, productRepository, logger, scoreThreshold, candidates = 3 }) {
    this.vectorStore = vectorStore;
    this.embedder = embedder;
    this.productRepository = productRepository;
    this.logger = logger;
    this.scoreThreshold = scoreThreshold;
    this.candidates = candidates;
  }

  async execute(queries) {
    const texts = queries.map((query) => String(query).trim());
    try {
      const vectors = await this.embedder.embed(texts);
      return Promise.all(texts.map(async (query, index) => {
        const hits = await this.vectorStore.search(vectors[index], { limit: this.candidates, scoreThreshold: this.scoreThreshold, type: KNOWLEDGE_TYPES.PRODUCT });
        return { query, candidates: hits.map((hit) => ({ productId: hit.payload.sourceId, name: hit.payload.name, score: Number(hit.score.toFixed(3)) })) };
      }));
    } catch (error) {
      this.logger.warn({ err: error }, 'falló la identificación de productos por vectores, se usa la búsqueda de texto completo');
      return Promise.all(texts.map(async (query) => ({
        query,
        candidates: (await this.productRepository.search(query, this.candidates)).map((product) => ({ productId: product.id, name: product.name, score: null }))
      })));
    }
  }
}
