import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { vectorStoreContract } from '../contracts/vector-store.contract.js';
import { loadConfig } from '../../src/main/config.js';
import { createQdrantClient } from '../../src/shared/adapters/outbound/qdrant/client.js';
import { QdrantVectorStore } from '../../src/features/knowledge/adapters/outbound/qdrant/qdrant.vector-store.js';
import { SyncKnowledge } from '../../src/features/knowledge/application/use-cases/sync-knowledge.use-case.js';
import { createMysqlWorld } from '../support/mysql-world.js';
import { HashingEmbedder, silentLogger } from '../support/fakes.js';

const { qdrant } = loadConfig(['qdrant']);
const client = createQdrantClient(qdrant);

async function createStore({ dimensions, name }) {
  const collection = `${qdrant.collection}_${name}_${process.pid}`;
  await client.deleteCollection(collection);
  const store = new QdrantVectorStore({ client, collection, dimensions });
  return { store, cleanup: () => client.deleteCollection(collection) };
}

vectorStoreContract('Qdrant', ({ dimensions }) => createStore({ dimensions, name: 'contract' }));

describe('Sincronización de conocimiento con MySQL y Qdrant reales', () => {
  let world;
  let target;

  before(async () => {
    world = await createMysqlWorld();
    target = await createStore({ dimensions: 1536, name: 'sync' });
  });

  after(async () => {
    await target.cleanup();
    await world.close();
  });

  it('sube los 21 puntos y no vuelve a generar embeddings sin cambios', async () => {
    const embedder = new HashingEmbedder({ dimensions: 1536 });
    const sync = new SyncKnowledge({ faqRepository: world.faqs, productRepository: world.products, vectorStore: target.store, embedder, logger: silentLogger });
    assert.deepEqual(await sync.execute(), { total: 21, embedded: 21, unchanged: 0, deleted: 0 });
    assert.deepEqual(await sync.execute(), { total: 21, embedded: 0, unchanged: 21, deleted: 0 });
    assert.equal((await target.store.listPoints('faq')).length, 11);
    assert.equal((await target.store.listPoints('product')).length, 10);
    await target.store.ping();
  });
});
