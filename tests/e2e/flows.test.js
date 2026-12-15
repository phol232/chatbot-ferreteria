import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { buildApplication } from '../../src/composition/build-application.js';
import { createApp } from '../../src/main/app.js';
import { loadConfig } from '../../src/main/config.js';
import { createQdrantClient } from '../../src/shared/adapters/outbound/qdrant/client.js';
import { QdrantVectorStore } from '../../src/features/knowledge/adapters/outbound/qdrant/qdrant.vector-store.js';
import { GREETING, NO_INFORMATION } from '../../src/features/conversation/domain/phrases.js';
import { createMysqlWorld } from '../support/mysql-world.js';
import { rootQuery } from '../support/mysql.js';
import { FixedClock, HashingEmbedder, ScriptedLlmClient, llmResponse, silentLogger, toolCall } from '../support/fakes.js';
import { API_KEY, httpConfig } from '../support/http.js';

describe('Flujos de punta a punta con MySQL y Qdrant reales', () => {
  const { qdrant } = loadConfig(['qdrant']);
  const client = createQdrantClient(qdrant);
  const collection = `${qdrant.collection}_e2e_${process.pid}`;
  const llm = new ScriptedLlmClient();
  const clock = new FixedClock('2026-12-14 10:00:00');
  let world;
  let app;

  before(async () => {
    world = await createMysqlWorld();
    await client.deleteCollection(collection);
    const embedder = new HashingEmbedder({ dimensions: 1536 });
    const application = buildApplication({
      adapters: { ...world, vectorStore: new QdrantVectorStore({ client, collection, dimensions: 1536 }), embedder, llmClient: llm, clock, logger: silentLogger },
      settings: { scoreThreshold: 0.3, productScoreThreshold: 0.3, historyLimit: 20, agentMaxIterations: 5 }
    });
    await application.syncKnowledge.execute();
    app = createApp({ config: httpConfig(), container: { ...application, logger: silentLogger, readiness: {} } });
  });

  after(async () => {
    await client.deleteCollection(collection);
    await world.close();
  });

  async function chat(userId, message) {
    const response = await request(app).post('/api/v1/chat').set('x-api-key', API_KEY).send({ userId, message }).expect(200);
    return response.body;
  }

  const stockOf = async (id) => (await rootQuery('SELECT stock FROM products WHERE id = ?', [id]))[0].stock;

  it('saluda, responde una FAQ y registra la consulta sin respuesta', async () => {
    llm.push({ text: GREETING });
    assert.equal((await chat('e2e-faq', 'hola')).reply, GREETING);
    llm.push({ toolCalls: [toolCall('search_knowledge', { query: '¿Atienden los domingos o feriados?' })] }, { text: 'No atendemos domingos ni feriados.' });
    await chat('e2e-faq', '¿abren domingos?');
    assert.match(llm.lastToolResult().results[0].answer, /No atendemos domingos/);
    llm.push({ toolCalls: [toolCall('search_knowledge', { query: '¿Cuál es el RUC?' })] }, { text: NO_INFORMATION });
    await chat('e2e-faq', '¿RUC?');
    const rows = await rootQuery("SELECT q.question FROM pending_questions q JOIN customers c ON c.id = q.customer_id WHERE c.external_id = 'e2e-faq'");
    assert.equal(rows.length, 1);
  });

  it('informa lo que no está en catálogo y el stock insuficiente', async () => {
    llm.push({ toolCalls: [toolCall('check_product_availability', { items: [{ query: 'tubos pvc', quantity: 1 }, { query: 'guantes de nitrilo', quantity: 3 }] })] }, { text: 'ok' });
    await chat('e2e-stock', 'tubos pvc y 3 guantes');
    const [pipes, gloves] = llm.lastToolResult().items;
    assert.equal(pipes.status, 'not_in_catalog');
    assert.deepEqual([gloves.status, gloves.missing], ['insufficient_stock', 2]);
  });

  it('registra un pedido completo, descuenta el stock y lo deja consultable', async () => {
    const before = await stockOf(1);
    llm.push(
      { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 2 }] }), toolCall('save_customer_details', { full_name: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' })] },
      { text: '¿Confirmas?' },
      { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] },
      { text: 'Registrado.' }
    );
    await chat('e2e-order', '2 cementos, soy Ana Pérez 987654321 Av. Lima 123');
    await chat('e2e-order', 'sí, confirmo');
    assert.equal(llm.lastToolResult().order.total, 'S/ 57.00');
    const paid = await request(app).post('/api/v1/chat').set('x-api-key', API_KEY).send({ userId: 'e2e-order', imageBase64: 'iVBORw0KGgo=' }).expect(200);
    const [code] = paid.body.reply.match(/PED-\d{6}-[0-9A-F]{4}/);
    assert.equal(await stockOf(1), before - 2);
    const found = await request(app).get(`/api/v1/orders/${code}`).set('x-api-key', API_KEY).expect(200);
    assert.equal(found.body.contact.fullName, 'Ana Pérez');
  });

  it('indica el siguiente horario hábil para un pedido hecho en domingo', async () => {
    clock.set('2026-12-13 11:00:00');
    llm.push(
      { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 7, quantity: 1 }] }), toolCall('save_customer_details', { full_name: 'Luis Rojas', phone: '912345678', address: 'Jr. Cusco 45' }), toolCall('create_order', { confirmed_by_customer: true })] },
      { text: 'Registrado.' }
    );
    await chat('e2e-sunday', 'una cinta, confirmo');
    assert.equal(llm.lastToolResult().attention.nextOpening, '2026-12-14 08:00:00');
    clock.set('2026-12-14 10:00:00');
  });

  it('procesa en orden dos mensajes simultáneos del mismo cliente', async () => {
    const events = [];
    const step = async (turn) => {
      const content = turn.input.at(-1).content;
      events.push(`inicio ${content}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
      events.push(`fin ${content}`);
      return llmResponse({ text: content });
    };
    llm.push(step, step);
    await Promise.all([chat('e2e-queue', 'uno'), chat('e2e-queue', 'dos')]);
    assert.deepEqual(events.map((event) => event.split(' ')[0]), ['inicio', 'fin', 'inicio', 'fin']);
  });
});
