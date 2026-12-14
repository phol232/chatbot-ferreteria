import { KNOWLEDGE_TYPES } from '../knowledge-point.js';

function toResult(payload, score) {
  if (payload.type === KNOWLEDGE_TYPES.FAQ) {
    return { type: 'faq', score: Number(score.toFixed(3)), question: payload.question, answer: payload.answer };
  }
  return { type: 'product', score: Number(score.toFixed(3)), productId: payload.sourceId, name: payload.name, description: payload.description, unit: payload.unit };
}

export class SearchKnowledge {
  constructor({ vectorStore, embedder, faqRepository, productRepository, logger, scoreThreshold, limit = 4 }) {
    this.vectorStore = vectorStore;
    this.embedder = embedder;
    this.faqRepository = faqRepository;
    this.productRepository = productRepository;
    this.logger = logger;
    this.scoreThreshold = scoreThreshold;
    this.limit = limit;
  }

  async execute({ query, type = null }) {
    const text = String(query ?? '').trim();
    if (!text) return { found: false, source: 'none', results: [] };
    try {
      const [vector] = await this.embedder.embed([text]);
      const hits = await this.vectorStore.search(vector, { limit: this.limit, scoreThreshold: this.scoreThreshold, type });
      const results = hits.map((hit) => toResult(hit.payload, hit.score));
      return { found: results.length > 0, source: 'vector', results };
    } catch (error) {
      this.logger.warn({ err: error }, 'falló la búsqueda vectorial, se usa la búsqueda de texto completo');
      return this.#fallback(text, type);
    }
  }

  async #fallback(text, type) {
    const results = [];
    if (type === null || type === KNOWLEDGE_TYPES.FAQ) {
      for (const faq of await this.faqRepository.search(text, this.limit)) {
        results.push({ type: 'faq', score: null, question: faq.question, answer: faq.answer });
      }
    }
    if (type === null || type === KNOWLEDGE_TYPES.PRODUCT) {
      for (const product of await this.productRepository.search(text, this.limit)) {
        results.push({ type: 'product', score: null, productId: product.id, name: product.name, description: product.description, unit: product.unit });
      }
    }
    return { found: results.length > 0, source: 'fulltext', results: results.slice(0, this.limit) };
  }
}
