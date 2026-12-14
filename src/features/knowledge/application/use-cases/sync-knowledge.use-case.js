import { faqDocument, productDocument } from '../knowledge-point.js';

export class SyncKnowledge {
  constructor({ faqRepository, productRepository, vectorStore, embedder, logger, batchSize = 64 }) {
    this.faqRepository = faqRepository;
    this.productRepository = productRepository;
    this.vectorStore = vectorStore;
    this.embedder = embedder;
    this.logger = logger;
    this.batchSize = batchSize;
  }

  async execute() {
    await this.vectorStore.ensureCollection();
    const documents = [
      ...(await this.faqRepository.listActive()).map(faqDocument),
      ...(await this.productRepository.listActive()).map(productDocument)
    ];
    const existing = new Map((await this.vectorStore.listPoints()).map((point) => [point.id, point.payload]));
    const changed = documents.filter((document) => existing.get(document.id)?.contentHash !== document.payload.contentHash);
    for (let start = 0; start < changed.length; start += this.batchSize) {
      const batch = changed.slice(start, start + this.batchSize);
      const vectors = await this.embedder.embed(batch.map((document) => document.text));
      await this.vectorStore.upsert(batch.map((document, index) => ({ id: document.id, vector: vectors[index], payload: document.payload })));
    }
    const current = new Set(documents.map((document) => document.id));
    const stale = [...existing.keys()].filter((id) => !current.has(id));
    if (stale.length > 0) await this.vectorStore.delete(stale);
    const summary = { total: documents.length, embedded: changed.length, unchanged: documents.length - changed.length, deleted: stale.length };
    this.logger.info(summary, 'base de conocimiento sincronizada');
    return summary;
  }
}
