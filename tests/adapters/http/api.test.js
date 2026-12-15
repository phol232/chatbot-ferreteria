import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { API_KEY, createHttpHarness } from '../../support/http.js';
import { toolCall } from '../../support/fakes.js';
import { GREETING, NO_INFORMATION } from '../../../src/features/conversation/domain/phrases.js';

const auth = { 'x-api-key': API_KEY };

describe('API HTTP', () => {
  it('responde /health y /ready, con 503 si una dependencia falla', async () => {
    const ok = await createHttpHarness();
    assert.deepEqual((await request(ok.app).get('/health').expect(200)).body, { status: 'ok' });
    assert.deepEqual((await request(ok.app).get('/ready').expect(200)).body, { status: 'ok', checks: { mysql: 'ok', qdrant: 'ok' } });
    const broken = await createHttpHarness({ readiness: { mysql: async () => {}, qdrant: async () => { throw new Error('caído'); } } });
    assert.deepEqual((await request(broken.app).get('/ready').expect(503)).body.checks, { mysql: 'ok', qdrant: 'error' });
  });

  it('exige la clave de API', async () => {
    const { app } = await createHttpHarness();
    const response = await request(app).post('/api/v1/chat').send({ userId: 'u', message: 'hola' }).expect(401);
    assert.equal(response.body.error.code, 'UNAUTHORIZED');
    assert.match(response.body.error.message, /clave de API/);
    assert.ok(response.body.error.requestId);
    await request(app).post('/api/v1/chat').set('x-api-key', 'incorrecta').send({}).expect(401);
  });

  it('valida el cuerpo y explica los errores en español', async () => {
    const { app } = await createHttpHarness();
    const invalid = await request(app).post('/api/v1/chat').set(auth).send({ userId: '' }).expect(400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    assert.deepEqual(invalid.body.error.details.map((issue) => issue.campo), ['body.userId', 'body.message']);
    const broken = await request(app).post('/api/v1/chat').set(auth).set('content-type', 'application/json').send('{mal').expect(400);
    assert.equal(broken.body.error.code, 'INVALID_JSON');
    await request(app).post('/api/v1/chat').set(auth).send({ userId: 'u', message: 'x'.repeat(9_000_000) }).expect(413);
  });

  it('conversa y permite consultar el historial, el pedido y las preguntas pendientes', async () => {
    const { app } = await createHttpHarness({
      steps: [
        { text: GREETING },
        { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 2 }] }), toolCall('save_customer_details', { full_name: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' })] },
        { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] },
        { text: 'Registrado.' },
        { toolCalls: [toolCall('register_unanswered_question', { question: '¿Cuál es el RUC?' })] },
        { text: NO_INFORMATION }
      ]
    });
    const chat = (message) => request(app).post('/api/v1/chat').set(auth).send({ userId: 'cliente', message }).expect(200);

    assert.equal((await chat('hola')).body.reply, GREETING);
    const order = await chat('2 cementos, confirmo');
    assert.deepEqual(order.body.toolsUsed, ['set_order_items', 'save_customer_details', 'create_order']);
    await chat('¿RUC?');

    const history = await request(app).get('/api/v1/conversations/cliente/messages?limit=200').set(auth).expect(200);
    const created = history.body.messages.find((message) => message.toolName === 'create_order');
    assert.equal(JSON.parse(created.content).order.code, undefined);
    const PNG = 'iVBORw0KGgo=';
    const paid = await request(app).post('/api/v1/chat').set(auth).send({ userId: 'cliente', imageBase64: PNG }).expect(200);
    const [code] = paid.body.reply.match(/PED-\d{6}-[0-9A-F]{4}/);

    const found = await request(app).get(`/api/v1/orders/${code}`).set(auth).expect(200);
    assert.equal(found.body.total, 'S/ 57.00');
    assert.equal(found.body.contact.phone, '987654321');

    const pending = await request(app).get('/api/v1/pending-questions?status=pending').set(auth).expect(200);
    assert.deepEqual(pending.body.questions.map((question) => question.userId), ['cliente']);
  });

  it('responde 404 en español para pedidos y rutas inexistentes', async () => {
    const { app } = await createHttpHarness();
    const order = await request(app).get('/api/v1/orders/PED-000000-0000').set(auth).expect(404);
    assert.equal(order.body.error.message, 'No se encontró el pedido');
    await request(app).get('/api/v1/orders/abc').set(auth).expect(400);
    const route = await request(app).get('/no-existe').expect(404);
    assert.match(route.body.error.message, /No existe la ruta/);
  });

  it('no expone detalles internos en errores inesperados', async () => {
    const { app } = await createHttpHarness({
      env: { NODE_ENV: 'production' },
      overrides: { processIncomingMessage: { execute: async () => { throw new Error('contraseña=secreta en la consulta'); } } }
    });
    const response = await request(app).post('/api/v1/chat').set(auth).send({ userId: 'u', message: 'hola' }).expect(500);
    assert.deepEqual(Object.keys(response.body.error).sort(), ['code', 'message', 'requestId']);
    assert.doesNotMatch(JSON.stringify(response.body), /secreta|stack/);
  });

  it('limita las solicitudes por minuto', async () => {
    const { app } = await createHttpHarness({ env: { RATE_LIMIT_PER_MINUTE: '2' } });
    const call = () => request(app).get('/api/v1/pending-questions').set(auth);
    await call().expect(200);
    await call().expect(200);
    const limited = await call().expect(429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');
  });

  it('publica la política de privacidad y cabeceras de seguridad', async () => {
    const { app } = await createHttpHarness();
    const response = await request(app).get('/privacy.html').expect(200);
    assert.match(response.text, /<html lang="es">/);
    assert.ok(response.headers['content-security-policy']);
    assert.equal(response.headers['x-powered-by'], undefined);
  });
});
