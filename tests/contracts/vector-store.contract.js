import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { VectorStorePort } from '../../src/features/knowledge/application/ports/outbound/vector-store.port.js';

const ids = {
  cement: '00000000-0000-4000-8000-000000000001',
  rebar: '00000000-0000-4000-8000-000000000002',
  hours: '00000000-0000-4000-8000-000000000003'
};

export function vectorStoreContract(name, createStore) {
  describe(`${name} VectorStore contract`, () => {
    let store;
    let cleanup;

    before(async () => {
      ({ store, cleanup } = await createStore({ dimensions: 4 }));
      VectorStorePort.assert(store);
      await store.ensureCollection();
      await store.ensureCollection();
      await store.upsert([
        { id: ids.cement, vector: [1, 0, 0, 0], payload: { type: 'product', sourceId: 1, contentHash: 'a' } },
        { id: ids.rebar, vector: [0.8, 0.6, 0, 0], payload: { type: 'product', sourceId: 2, contentHash: 'b' } },
        { id: ids.hours, vector: [0, 0, 1, 0], payload: { type: 'faq', sourceId: 9, contentHash: 'c' } }
      ]);
    });

    after(async () => {
      await cleanup?.();
    });

    it('returns the closest points first with their payload', async () => {
      const hits = await store.search([1, 0, 0, 0], { limit: 2 });
      assert.deepEqual(hits.map((hit) => hit.id), [ids.cement, ids.rebar]);
      assert.ok(hits[0].score > hits[1].score);
      assert.deepEqual(hits[0].payload, { type: 'product', sourceId: 1, contentHash: 'a' });
    });

    it('filters by type and score threshold', async () => {
      assert.deepEqual((await store.search([1, 0, 0, 0], { type: 'faq', limit: 5, scoreThreshold: 0.5 })), []);
      const hits = await store.search([0, 0, 1, 0], { type: 'faq', limit: 5, scoreThreshold: 0.5 });
      assert.deepEqual(hits.map((hit) => hit.id), [ids.hours]);
    });

    it('lists points by type and overwrites them on upsert', async () => {
      await store.upsert([{ id: ids.cement, vector: [1, 0, 0, 0], payload: { type: 'product', sourceId: 1, contentHash: 'changed' } }]);
      const products = await store.listPoints('product');
      assert.deepEqual(products.map((point) => point.id).sort(), [ids.cement, ids.rebar]);
      assert.equal(products.find((point) => point.id === ids.cement).payload.contentHash, 'changed');
    });

    it('deletes points', async () => {
      await store.delete([ids.rebar]);
      assert.deepEqual((await store.listPoints('product')).map((point) => point.id), [ids.cement]);
    });
  });
}
