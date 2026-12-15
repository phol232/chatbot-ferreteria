import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GraphApiSender, splitMessage, MESSENGER_TEXT_LIMIT } from '../../src/features/channels/messenger/adapters/outbound/graph-api.sender.js';
import { ExternalServiceError } from '../../src/shared/domain/errors.js';

function sender(statuses) {
  const requests = [];
  const waits = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    const status = statuses.shift() ?? 200;
    if (status === 'red') throw new TypeError('fetch failed');
    return new Response(JSON.stringify({ message_id: 'mid' }), { status });
  };
  const api = new GraphApiSender({ pageAccessToken: 'token-secreto', graphApiVersion: 'v24.0', fetchImpl, wait: async (ms) => waits.push(ms) });
  return { api, requests, waits };
}

describe('GraphApiSender', () => {
  it('parte los mensajes largos sin superar el límite ni perder texto', () => {
    const text = Array.from({ length: 300 }, (_, index) => `Línea número ${index}.`).join('\n');
    const chunks = splitMessage(text);
    assert.ok(chunks.length > 1);
    assert.ok(chunks.every((chunk) => chunk.length <= MESSENGER_TEXT_LIMIT));
    assert.equal(chunks.join('\n'), text);
    assert.equal(splitMessage('x'.repeat(4500)).join(''), 'x'.repeat(4500));
  });

  it('envía el indicador de escritura y cada bloque al endpoint de la versión configurada', async () => {
    const { api, requests } = sender([]);
    await api.sendTyping('psid-1', true);
    await api.sendText('psid-1', 'a'.repeat(2500));
    assert.match(requests[0].url, /graph\.facebook\.com\/v24\.0\/me\/messages/);
    assert.equal(requests[0].body.sender_action, 'typing_on');
    assert.equal(requests.length, 3);
    assert.deepEqual(requests[1].body.recipient, { id: 'psid-1' });
  });

  it('configura el perfil de Messenger en su propio endpoint', async () => {
    const { api, requests } = sender([]);
    await api.setProfile({ get_started: { payload: 'GET_STARTED' } });
    assert.match(requests[0].url, /\/v24\.0\/me\/messenger_profile\?/);
    assert.deepEqual(requests[0].body, { get_started: { payload: 'GET_STARTED' } });
  });

  it('reintenta ante 429, 5xx y fallos de red', async () => {
    const { api, requests, waits } = sender([429, 'red', 200]);
    await api.sendText('p', 'hola');
    assert.equal(requests.length, 3);
    assert.deepEqual(waits, [500, 1000]);
  });

  it('no reintenta errores del cliente ni expone el token en el error', async () => {
    const { api, requests } = sender([400]);
    await assert.rejects(api.sendText('p', 'hola'), (error) => {
      assert.ok(error instanceof ExternalServiceError);
      assert.doesNotMatch(`${error.message} ${error.cause?.message}`, /token-secreto/);
      return true;
    });
    assert.equal(requests.length, 1);
  });
});
