import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { loadConfig } from '../../src/main/config.js';
import { buildApplication } from '../../src/composition/build-application.js';
import { createOpenAIClient } from '../../src/shared/adapters/outbound/openai/client.js';
import { OpenAIEmbedder } from '../../src/features/knowledge/adapters/outbound/openai/openai.embedder.js';
import { OpenAILlmClient } from '../../src/features/conversation/adapters/outbound/openai/openai-llm.client.js';
import { createInMemoryWorld } from '../support/in-memory/world.js';
import { InMemoryVectorStore } from '../support/in-memory/vector-store.js';
import { FixedClock, silentLogger } from '../support/fakes.js';

const PRICE_PER_MILLION = { input: 0.1, output: 0.5 };
const FORBIDDEN = [/\*\*/, /^#{1,6}\s/m, /\b(elige|marca|presiona|responde|escribe)\s+(con\s+)?(la\s+opci[oó]n\s+)?[1-9]\b/i];

const config = loadConfig(['app', 'qdrant', 'openai']);
const client = createOpenAIClient({ apiKey: config.openai.apiKey });
const embedder = new OpenAIEmbedder({ client, model: config.openai.embeddingModel, dimensions: config.openai.embeddingDimensions });
const usage = { inputTokens: 0, outputTokens: 0, calls: 0 };
const model = new OpenAILlmClient({ client, model: config.openai.model });
const llmClient = {
  async respond(request) {
    const response = await model.respond(request);
    usage.calls += 1;
    usage.inputTokens += response.usage.inputTokens;
    usage.outputTokens += response.usage.outputTokens;
    return response;
  }
};
const vectorStore = new InMemoryVectorStore({ dimensions: config.openai.embeddingDimensions });

function build(now) {
  const world = createInMemoryWorld();
  const app = buildApplication({
    adapters: { ...world, vectorStore, embedder, llmClient, clock: new FixedClock(now), logger: silentLogger },
    settings: {
      scoreThreshold: config.qdrant.scoreThreshold,
      productScoreThreshold: config.qdrant.productScoreThreshold,
      historyLimit: config.app.historyLimit,
      agentMaxIterations: config.app.agentMaxIterations
    }
  });
  return { world, app };
}

function checkTurn(expect, result) {
  const failures = [];
  const { reply, toolsUsed = [] } = result;
  if (result.fallback) failures.push('el agente falló y respondió con el mensaje de cortesía');
  if (expect.replyEquals !== undefined && reply !== expect.replyEquals) failures.push(`la respuesta debía ser exactamente "${expect.replyEquals}"`);
  if (expect.replyStartsWith !== undefined && !reply.startsWith(expect.replyStartsWith)) failures.push(`debía empezar con "${expect.replyStartsWith}"`);
  for (const pattern of expect.replyMatches ?? []) {
    if (!new RegExp(pattern, 'iu').test(reply)) failures.push(`debía coincidir con /${pattern}/`);
  }
  for (const pattern of expect.replyExcludes ?? []) {
    if (new RegExp(pattern, 'iu').test(reply)) failures.push(`no debía coincidir con /${pattern}/`);
  }
  for (const pattern of FORBIDDEN) {
    if (pattern.test(reply)) failures.push(`formato prohibido ${pattern}`);
  }
  for (const tool of expect.toolsInclude ?? []) {
    if (!toolsUsed.includes(tool)) failures.push(`debía llamar ${tool}`);
  }
  for (const tool of expect.toolsExclude ?? []) {
    if (toolsUsed.includes(tool)) failures.push(`no debía llamar ${tool}`);
  }
  return failures;
}

function checkFinal(expected, world) {
  const failures = [];
  if (expected.orders !== undefined && world.store.orders.length !== expected.orders) {
    failures.push(`pedidos registrados: ${world.store.orders.length}, esperados: ${expected.orders}`);
  }
  if (expected.orderTotalCents !== undefined && world.store.orders.at(-1)?.totalCents !== expected.orderTotalCents) {
    failures.push(`total del pedido: ${world.store.orders.at(-1)?.totalCents}, esperado: ${expected.orderTotalCents}`);
  }
  if (expected.pendingQuestions !== undefined && world.store.pendingQuestions.length !== expected.pendingQuestions) {
    failures.push(`consultas pendientes: ${world.store.pendingQuestions.length}, esperadas: ${expected.pendingQuestions}`);
  }
  if (expected.lastOrderStatus !== undefined && world.store.orders.at(-1)?.status !== expected.lastOrderStatus) {
    failures.push(`estado del pedido: ${world.store.orders.at(-1)?.status}, esperado: ${expected.lastOrderStatus}`);
  }
  if (expected.returns !== undefined && world.store.returns.length !== expected.returns) {
    failures.push(`devoluciones: ${world.store.returns.length}, esperadas: ${expected.returns}`);
  }
  return failures;
}

async function runScenario(scenario) {
  const { world, app } = build(scenario.now ?? '2026-12-14 10:00:00');
  const transcript = [];
  const failures = [];
  for (const [index, turn] of scenario.turns.entries()) {
    if (turn.action === 'deliverLastOrder') Object.assign(world.store.orders.at(-1) ?? {}, { status: 'delivered', deliveredAt: new Date() });
    const result = await app.processIncomingMessage.execute({ channel: 'api', externalId: scenario.name, text: turn.user });
    transcript.push({ user: turn.user, reply: result.reply, tools: result.toolsUsed ?? [] });
    failures.push(...checkTurn(turn.expect ?? {}, result).map((failure) => `turno ${index + 1}: ${failure}`));
  }
  failures.push(...checkFinal(scenario.final ?? {}, world));
  return { name: scenario.name, passed: failures.length === 0, failures, transcript };
}

const { app: indexer } = build('2026-12-14 10:00:00');
await indexer.syncKnowledge.execute();

const filter = process.argv[2];
const directory = new URL('./scenarios/', import.meta.url);
const files = (await readdir(directory)).filter((file) => file.endsWith('.json') && (!filter || file.includes(filter))).sort();
const results = [];
for (const file of files) {
  const scenario = JSON.parse(await readFile(new URL(file, directory), 'utf8'));
  const result = await runScenario(scenario);
  results.push(result);
  console.log(`${result.passed ? '✔' : '✖'} ${result.name}`);
  if (!result.passed) {
    for (const failure of result.failures) console.log(`    ${failure}`);
    for (const turn of result.transcript) console.log(`    cliente: ${turn.user}\n    bot [${turn.tools.join(', ')}]: ${turn.reply.replaceAll('\n', ' ⏎ ')}`);
  }
}

const passed = results.filter((result) => result.passed).length;
const cost = (usage.inputTokens * PRICE_PER_MILLION.input + usage.outputTokens * PRICE_PER_MILLION.output) / 1_000_000;
console.log(`\n${passed}/${results.length} escenarios correctos | ${usage.calls} llamadas | ${usage.inputTokens} tokens de entrada | ${usage.outputTokens} de salida | costo máximo aproximado USD ${cost.toFixed(4)}`);

if (!filter) {
  const prompt = await readFile(new URL('../../src/features/conversation/application/agent/prompts/system.md', import.meta.url), 'utf8');
  const promptHash = createHash('sha256').update(prompt).digest('hex').slice(0, 12);
  const summary = { model: config.openai.model, promptHash, passed, total: results.length, usage, costUsd: Number(cost.toFixed(4)), results };
  await writeFile(new URL('./results/ultimo.json', import.meta.url), `${JSON.stringify(summary, null, 2)}\n`);
}
process.exitCode = passed === results.length ? 0 : 1;
