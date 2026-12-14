import { ExternalServiceError } from '../../../../../shared/domain/errors.js';

const PAGE_SIZE = 256;

export class QdrantVectorStore {
  constructor({ client, collection, dimensions }) {
    this.client = client;
    this.collection = collection;
    this.dimensions = dimensions;
  }

  async #guard(operation, work) {
    try {
      return await work();
    } catch (error) {
      throw new ExternalServiceError('qdrant', `Falló la operación ${operation} en Qdrant`, { cause: error });
    }
  }

  #filter(type) {
    return type ? { must: [{ key: 'type', match: { value: type } }] } : undefined;
  }

  async ensureCollection() {
    return this.#guard('ensureCollection', async () => {
      const { exists } = await this.client.collectionExists(this.collection);
      if (!exists) {
        await this.client.createCollection(this.collection, { vectors: { size: this.dimensions, distance: 'Cosine' } });
      } else {
        const info = await this.client.getCollection(this.collection);
        const size = info.config?.params?.vectors?.size;
        if (size !== this.dimensions) {
          throw new Error(`La colección ${this.collection} tiene ${size} dimensiones y se esperaban ${this.dimensions}`);
        }
      }
      await this.client.createPayloadIndex(this.collection, { field_name: 'type', field_schema: 'keyword', wait: true });
    });
  }

  async upsert(points) {
    if (points.length === 0) return;
    await this.#guard('upsert', () => this.client.upsert(this.collection, { wait: true, points }));
  }

  async search(vector, { limit = 5, scoreThreshold = 0, type = null } = {}) {
    return this.#guard('search', async () => {
      const response = await this.client.query(this.collection, {
        query: vector,
        limit,
        score_threshold: scoreThreshold,
        filter: this.#filter(type),
        with_payload: true,
        with_vector: false
      });
      return response.points.map((point) => ({ id: String(point.id), score: point.score, payload: point.payload }));
    });
  }

  async listPoints(type = null) {
    return this.#guard('listPoints', async () => {
      const points = [];
      let offset;
      do {
        const page = await this.client.scroll(this.collection, { filter: this.#filter(type), limit: PAGE_SIZE, offset, with_payload: true, with_vector: false });
        points.push(...page.points.map((point) => ({ id: String(point.id), payload: point.payload })));
        offset = page.next_page_offset ?? undefined;
      } while (offset !== undefined && offset !== null);
      return points;
    });
  }

  async delete(ids) {
    if (ids.length === 0) return;
    await this.#guard('delete', () => this.client.delete(this.collection, { wait: true, points: ids }));
  }

  async ping() {
    await this.#guard('ping', () => this.client.collectionExists(this.collection));
  }
}
