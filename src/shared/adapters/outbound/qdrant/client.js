import { QdrantClient } from '@qdrant/js-client-rest';

export function createQdrantClient({ url, apiKey }) {
  return new QdrantClient({ url, apiKey, checkCompatibility: false });
}
