import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../support/harness.js';
import { knowledgePointId } from '../../src/features/knowledge/application/knowledge-point.js';

describe('SyncKnowledge', () => {
  it('embeds every FAQ and product once and only re-embeds what changed', async () => {
    const { app, world, vectorStore, embedder } = await createHarness({ sync: false });
    assert.deepEqual(await app.syncKnowledge.execute(), { total: 21, embedded: 21, unchanged: 0, deleted: 0 });
    const calls = embedder.calls;
    assert.deepEqual(await app.syncKnowledge.execute(), { total: 21, embedded: 0, unchanged: 21, deleted: 0 });
    assert.equal(embedder.calls, calls);

    world.store.faqs[0].answer = 'Respuesta actualizada.';
    world.store.products.find((product) => product.id === 10).active = false;
    assert.deepEqual(await app.syncKnowledge.execute(), { total: 20, embedded: 1, unchanged: 19, deleted: 1 });
    const point = (await vectorStore.listPoints('faq')).find((entry) => entry.id === knowledgePointId('faq', 1));
    assert.equal(point.payload.answer, 'Respuesta actualizada.');
  });

  it('uses deterministic UUIDs per type and source', () => {
    assert.equal(knowledgePointId('faq', 1), knowledgePointId('faq', 1));
    assert.notEqual(knowledgePointId('faq', 1), knowledgePointId('product', 1));
    assert.match(knowledgePointId('product', 7), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('SearchKnowledge', () => {
  it('finds paraphrased FAQs and reports found:false below the threshold', async () => {
    const { app } = await createHarness();
    const sundays = await app.searchKnowledge.execute({ query: '¿atienden los domingos?' });
    assert.equal(sundays.found, true);
    assert.equal(sundays.source, 'vector');
    assert.match(sundays.results[0].answer, /No atendemos domingos/);
    assert.deepEqual(await app.searchKnowledge.execute({ query: '¿cuál es el RUC?' }), { found: false, source: 'vector', results: [] });
  });

  it('falls back to full-text search when the vector side fails', async () => {
    const { app, embedder } = await createHarness();
    embedder.failing = true;
    const result = await app.searchKnowledge.execute({ query: 'domingos feriados' });
    assert.equal(result.source, 'fulltext');
    assert.match(result.results[0].question, /domingos/);
  });
});

describe('CheckAvailability', () => {
  it('resolves informal names and reads live stock', async () => {
    const { app } = await createHarness();
    const lines = await app.checkAvailability.execute([
      { query: 'cemento', quantity: 2 },
      { query: 'guantes', quantity: 3 },
      { query: 'tubos de pvc', quantity: 1 },
      { query: 'varilla de fierro', quantity: 1 }
    ]);
    assert.deepEqual(lines.map((line) => [line.status, line.product?.productId ?? null, line.missing ?? null]), [
      ['available', 1, 0],
      ['insufficient_stock', 9, 2],
      ['not_in_catalog', null, null],
      ['available', 2, 0]
    ]);
    assert.equal(lines[0].product.price, 'S/ 28.50');
  });

  it('reports out_of_stock when the product exists but has no units', async () => {
    const { app, world } = await createHarness();
    world.store.products.find((product) => product.id === 8).stock = 0;
    const [line] = await app.checkAvailability.execute([{ query: 'llave stillson', quantity: 1 }]);
    assert.equal(line.status, 'out_of_stock');
  });
});
