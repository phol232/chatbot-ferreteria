import { buildApplication } from '../../src/composition/build-application.js';
import { createInMemoryWorld } from './in-memory/world.js';
import { InMemoryVectorStore } from './in-memory/vector-store.js';
import { FixedClock, HashingEmbedder, ScriptedLlmClient, silentLogger } from './fakes.js';

export async function createHarness({ steps = [], now = '2026-12-14 10:00:00', sync = true, settings = {}, channelSender = null, mediaDownloader = { downloadBase64: async () => '' }, logger = silentLogger } = {}) {
  const world = createInMemoryWorld();
  const embedder = new HashingEmbedder();
  const vectorStore = new InMemoryVectorStore({ dimensions: embedder.dimensions });
  const llmClient = new ScriptedLlmClient(steps);
  const clock = new FixedClock(now);
  const app = buildApplication({
    adapters: { ...world, vectorStore, embedder, llmClient, clock, channelSender, mediaDownloader, logger },
    settings: { scoreThreshold: 0.3, productScoreThreshold: 0.3, historyLimit: 20, agentMaxIterations: 5, ...settings }
  });
  if (sync) await app.syncKnowledge.execute();
  return { app, world, embedder, vectorStore, llmClient, clock };
}
