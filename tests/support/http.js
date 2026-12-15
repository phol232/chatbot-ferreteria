import { createHmac } from 'node:crypto';
import { loadConfig } from '../../src/main/config.js';
import { createApp } from '../../src/main/app.js';
import { createHarness } from './harness.js';
import { RecordingChannelSender, silentLogger } from './fakes.js';

export const API_KEY = 'test-api-key-123456';
export const APP_SECRET = 'test-app-secret';
export const VERIFY_TOKEN = 'test-verify-token';

export function httpConfig(overrides = {}) {
  return loadConfig(['app', 'meta'], {
    NODE_ENV: 'test',
    API_KEY,
    PAGE_ACCESS_TOKEN: 'test-page-token',
    APP_SECRET,
    VERIFY_TOKEN,
    RATE_LIMIT_PER_MINUTE: '1000',
    ...overrides
  });
}

export async function createHttpHarness({ env = {}, steps = [], readiness, overrides, mediaDownloader } = {}) {
  const channelSender = new RecordingChannelSender();
  const harness = await createHarness({ steps, channelSender, mediaDownloader });
  const config = httpConfig(env);
  const container = {
    ...harness.app,
    logger: silentLogger,
    readiness: readiness ?? { mysql: async () => {}, qdrant: async () => {} },
    ...overrides
  };
  const app = createApp({ config, container });
  return { ...harness, app, channelSender };
}

export function sign(rawBody, secret = APP_SECRET) {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}
