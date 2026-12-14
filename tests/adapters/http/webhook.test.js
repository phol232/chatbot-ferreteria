import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { VERIFY_TOKEN, createHttpHarness, sign } from '../../support/http.js';
import { GREETING, UNSUPPORTED_MESSAGE } from '../../../src/features/conversation/domain/phrases.js';

const envelope = (...messaging) => JSON.stringify({ object: 'page', entry: [{ id: 'page', time: 1, messaging }] });
const textEvent = (mid, text, extra = {}) => ({ sender: { id: 'psid-1' }, recipient: { id: 'page' }, timestamp: 1, message: { mid, text, ...extra } });

async function deliver(app, body, signature = sign(body)) {
  const response = await request(app).post('/webhook').set('content-type', 'application/json').set('x-hub-signature-256', signature).send(body);
  await app.locals.drain();
  return response;
}

const texts = (sender) => sender.sent.filter((entry) => entry.type === 'text').map((entry) => entry.text);

describe('Webhook de Messenger', () => {
  it('verifica la suscripción de Meta', async () => {
    const { app } = await createHttpHarness();
    const ok = await request(app).get('/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFY_TOKEN, 'hub.challenge': '12345' }).expect(200);
    assert.equal(ok.text, '12345');
    await request(app).get('/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'malo', 'hub.challenge': '1' }).expect(403);
  });

  it('rechaza firmas inválidas o ausentes sin procesar nada', async () => {
    const { app, channelSender } = await createHttpHarness();
    const body = envelope(textEvent('m1', 'hola'));
    assert.equal((await deliver(app, body, sign(body, 'otro-secreto'))).status, 401);
    await request(app).post('/webhook').set('content-type', 'application/json').send(body).expect(401);
    assert.deepEqual(channelSender.sent, []);
  });

  it('responde con escritura y texto, y omite el evento duplicado', async () => {
    const { app, channelSender } = await createHttpHarness({ steps: [{ text: GREETING }] });
    const body = envelope(textEvent('m1', 'hola'));
    const first = await deliver(app, body);
    assert.equal(first.status, 200);
    assert.equal(first.text, 'EVENT_RECEIVED');
    await deliver(app, body);
    assert.deepEqual(channelSender.sent.map((entry) => entry.type), ['typing', 'text']);
    assert.deepEqual(texts(channelSender), [GREETING]);
  });

  it('atiende el botón Empezar y los adjuntos, e ignora ecos y confirmaciones', async () => {
    const { app, channelSender, llmClient } = await createHttpHarness();
    await deliver(app, envelope(
      { sender: { id: 'psid-2' }, timestamp: 2, postback: { mid: 'p1', title: 'Empezar', payload: 'GET_STARTED' } },
      { sender: { id: 'psid-3' }, timestamp: 3, message: { mid: 'a1', attachments: [{ type: 'image' }] } },
      textEvent('e1', 'eco', { is_echo: true }),
      { sender: { id: 'psid-4' }, timestamp: 4, delivery: { watermark: 1 } }
    ));
    assert.deepEqual(texts(channelSender).sort(), [GREETING, `${GREETING}\n\n${UNSUPPORTED_MESSAGE}`].sort());
    assert.equal(llmClient.requests.length, 0);
  });

  it('procesa en orden los mensajes seguidos del mismo cliente', async () => {
    const { app, channelSender } = await createHttpHarness({ steps: [{ text: 'primera', delayMs: 40 }, { text: 'segunda' }] });
    await deliver(app, envelope(textEvent('o1', 'uno'), textEvent('o2', 'dos')));
    assert.deepEqual(texts(channelSender), [`${GREETING}\n\nprimera`, 'segunda']);
  });

  it('queda deshabilitado si Messenger no está configurado', async () => {
    const { app } = await createHttpHarness({ env: { APP_SECRET: '' } });
    await request(app).get('/webhook').expect(404);
  });
});
