import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAIClient } from '../../src/shared/adapters/outbound/openai/client.js';
import { OpenAIEmbedder } from '../../src/features/knowledge/adapters/outbound/openai/openai.embedder.js';
import { OpenAILlmClient } from '../../src/features/conversation/adapters/outbound/openai/openai-llm.client.js';
import { ExternalServiceError } from '../../src/shared/domain/errors.js';

function fakeFetch(responses) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), body: JSON.parse(init.body) });
    const next = responses.shift();
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } });
  };
  return { fetchImpl, requests };
}

const clientWith = (fetchImpl, maxRetries = 0) => createOpenAIClient({ apiKey: 'sk-test-not-real', fetchImpl, maxRetries });

const modelResponse = (output) => ({ id: 'resp_1', object: 'response', status: 'completed', output, usage: { input_tokens: 12, output_tokens: 4 } });

const reasoning = { id: 'rs_1', type: 'reasoning', summary: [], encrypted_content: 'cifrado' };
const functionCall = { id: 'fc_1', type: 'function_call', call_id: 'call_1', name: 'search_knowledge', arguments: '{"query":"horario"}', status: 'completed' };
const answer = { id: 'msg_1', type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'De lunes a sábado.', annotations: [] }] };

const tools = [{ name: 'search_knowledge', description: 'Busca', parameters: { type: 'object', properties: {}, required: [], additionalProperties: false } }];

describe('OpenAILlmClient', () => {
  it('envía tools strict sin almacenar la respuesta y reenvía el razonamiento junto al resultado de la tool', async () => {
    const { fetchImpl, requests } = fakeFetch([{ body: modelResponse([reasoning, functionCall]) }, { body: modelResponse([answer]) }]);
    const llm = new OpenAILlmClient({ client: clientWith(fetchImpl), model: 'modelo-de-prueba' });
    const input = [{ type: 'message', role: 'user', content: '¿horario?' }];

    const first = await llm.respond({ instructions: 'sistema', input, tools });
    assert.deepEqual(first.toolCalls, [{ callId: 'call_1', name: 'search_knowledge', arguments: '{"query":"horario"}' }]);
    assert.deepEqual(first.usage, { inputTokens: 12, outputTokens: 4 });

    const second = await llm.respond({
      instructions: 'sistema',
      input: [...input, ...first.items, { type: 'tool_result', callId: 'call_1', output: '{"ok":true}' }],
      tools,
      toolChoice: 'none'
    });
    assert.equal(second.text, 'De lunes a sábado.');

    const [request, followUp] = requests.map((entry) => entry.body);
    assert.equal(request.store, false);
    assert.equal(request.tools[0].type, 'function');
    assert.equal(request.tools[0].strict, true);
    assert.deepEqual(request.input, [{ role: 'user', content: '¿horario?' }]);
    assert.equal(followUp.tool_choice, 'none');
    assert.deepEqual(followUp.input.map((item) => item.type ?? item.role), ['user', 'reasoning', 'function_call', 'function_call_output']);
    assert.equal(followUp.input[1].encrypted_content, 'cifrado');
  });

  it('reintenta ante un 429 y traduce el fallo definitivo a un error en español', async () => {
    const retried = fakeFetch([{ status: 429, body: { error: { message: 'límite' } } }, { body: modelResponse([answer]) }]);
    const llm = new OpenAILlmClient({ client: clientWith(retried.fetchImpl, 2), model: 'm' });
    assert.equal((await llm.respond({ instructions: '', input: [], tools: [] })).text, 'De lunes a sábado.');
    assert.equal(retried.requests.length, 2);

    const failing = fakeFetch([{ status: 400, body: { error: { message: 'mal', code: 'invalid' } } }]);
    await assert.rejects(
      new OpenAILlmClient({ client: clientWith(failing.fetchImpl), model: 'm' }).respond({ instructions: '', input: [], tools: [] }),
      (error) => error instanceof ExternalServiceError && /Falló la solicitud al modelo: 400/.test(error.message)
    );
  });
});

describe('OpenAIEmbedder', () => {
  it('pide las dimensiones configuradas y respeta el orden de entrada', async () => {
    const { fetchImpl, requests } = fakeFetch([{ body: { object: 'list', model: 'e', data: [{ index: 1, embedding: [2] }, { index: 0, embedding: [1] }] } }]);
    const embedder = new OpenAIEmbedder({ client: clientWith(fetchImpl), model: 'e', dimensions: 1536 });
    assert.deepEqual(await embedder.embed(['a', 'b']), [[1], [2]]);
    assert.equal(requests[0].body.dimensions, 1536);
    assert.deepEqual(await embedder.embed([]), []);
    assert.equal(requests.length, 1);
  });
});
