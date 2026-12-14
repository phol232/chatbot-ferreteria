function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] ** 2;
    normB += b[index] ** 2;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}

export class InMemoryVectorStore {
  constructor({ dimensions }) {
    this.dimensions = dimensions;
    this.points = new Map();
  }

  async ensureCollection() {}

  async upsert(points) {
    for (const point of points) {
      if (point.vector.length !== this.dimensions) throw new Error(`Se esperaban ${this.dimensions} dimensiones`);
      this.points.set(point.id, structuredClone(point));
    }
  }

  async search(vector, { limit = 5, scoreThreshold = 0, type = null } = {}) {
    return [...this.points.values()]
      .filter((point) => type === null || point.payload.type === type)
      .map((point) => ({ id: point.id, score: cosine(vector, point.vector), payload: structuredClone(point.payload) }))
      .filter((hit) => hit.score >= scoreThreshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  async listPoints(type = null) {
    return [...this.points.values()]
      .filter((point) => type === null || point.payload.type === type)
      .map((point) => ({ id: point.id, payload: structuredClone(point.payload) }));
  }

  async delete(ids) {
    for (const id of ids) this.points.delete(id);
  }
}
