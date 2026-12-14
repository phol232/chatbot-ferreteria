import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { AgentRunner } from '../../src/features/conversation/application/agent/agent-runner.js';
import { defineTool, toStrictJsonSchema } from '../../src/features/conversation/application/agent/tool.js';
import { DomainError } from '../../src/shared/domain/errors.js';
import { ScriptedLlmClient, silentLogger, toolCall } from '../support/fakes.js';

const echo = defineTool({
  name: 'echo',
  description: 'Echo',
  input: z.object({ value: z.number().int().min(1) }),
  async execute({ value }) {
    if (value === 13) throw new DomainError('UNLUCKY', 'Número de mala suerte');
    if (value === 99) throw new Error('contraseña de base de datos filtrada en el mensaje');
    return { echoed: value };
  }
});

function runner(steps, maxIterations = 3) {
  const llmClient = new ScriptedLlmClient(steps);
  return { llmClient, agent: new AgentRunner({ llmClient, tools: [echo], maxIterations, logger: silentLogger }) };
}

describe('AgentRunner', () => {
  it('runs tool calls and feeds the results back until the model answers', async () => {
    const { agent, llmClient } = runner([{ toolCalls: [toolCall('echo', { value: 2 }, 'c1')] }, { text: 'listo' }]);
    const result = await agent.run({ instructions: 'x', history: [], userMessage: 'hola', context: {} });
    assert.equal(result.text, 'listo');
    assert.deepEqual(result.toolEvents, [{ name: 'echo', arguments: { value: 2 }, result: { ok: true, echoed: 2 }, ok: true }]);
    const second = llmClient.requests[1].input;
    assert.deepEqual(second.at(-1), { type: 'tool_result', callId: 'c1', output: JSON.stringify({ ok: true, echoed: 2 }) });
    assert.deepEqual(second[0], { type: 'message', role: 'user', content: 'hola' });
    assert.equal(result.usage.inputTokens, 20);
  });

  it('returns validation, unknown tool and domain errors to the model instead of throwing', async () => {
    const { agent, llmClient } = runner([
      { toolCalls: [toolCall('echo', { value: 0 }, 'a'), toolCall('nope', {}, 'b'), toolCall('echo', { value: 13 }, 'c'), { callId: 'd', name: 'echo', arguments: '{bad' }] },
      { text: 'ok' }
    ]);
    await agent.run({ instructions: 'x', history: [], userMessage: 'hola', context: {} });
    assert.deepEqual(llmClient.lastToolResults().map((result) => result.error.code), ['INVALID_ARGUMENTS', 'UNKNOWN_TOOL', 'UNLUCKY', 'INVALID_JSON']);
  });

  it('hides unexpected error details from the model', async () => {
    const { agent, llmClient } = runner([{ toolCalls: [toolCall('echo', { value: 99 })] }, { text: 'ok' }]);
    await agent.run({ instructions: 'x', history: [], userMessage: 'hola', context: {} });
    const [result] = llmClient.lastToolResults();
    assert.equal(result.error.code, 'TOOL_FAILED');
    assert.doesNotMatch(JSON.stringify(result), /contraseña/);
  });

  it('forces a final answer without tools after the iteration limit', async () => {
    const loop = { toolCalls: [toolCall('echo', { value: 1 })] };
    const { agent, llmClient } = runner([loop, loop, { toolCalls: [toolCall('echo', { value: 1 })], text: 'respuesta final' }], 2);
    const result = await agent.run({ instructions: 'x', history: [], userMessage: 'hola', context: {} });
    assert.equal(result.text, 'respuesta final');
    assert.deepEqual(llmClient.requests.map((request) => request.toolChoice), ['auto', 'auto', 'none']);
  });

  it('builds strict JSON schemas accepted by function calling', () => {
    const schema = toStrictJsonSchema(z.object({ items: z.array(z.object({ id: z.number().int().positive(), note: z.string().nullable() })).min(1) }));
    assert.equal(schema.$schema, undefined);
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.properties.items.items.required, ['id', 'note']);
    assert.equal(schema.properties.items.items.properties.id.minimum, 1);
    assert.equal(schema.properties.items.items.properties.id.exclusiveMinimum, undefined);
  });
});
