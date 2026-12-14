import { ExternalServiceError } from '../../../../../shared/domain/errors.js';

export class OpenAIEmbedder {
  constructor({ client, model, dimensions }) {
    this.client = client;
    this.model = model;
    this.dimensions = dimensions;
  }

  async embed(texts) {
    if (texts.length === 0) return [];
    try {
      const response = await this.client.embeddings.create({ model: this.model, input: texts, dimensions: this.dimensions, encoding_format: 'float' });
      return response.data.toSorted((a, b) => a.index - b.index).map((item) => item.embedding);
    } catch (error) {
      throw new ExternalServiceError('openai-embeddings', 'Falló la solicitud de embeddings a OpenAI', { cause: error });
    }
  }
}
