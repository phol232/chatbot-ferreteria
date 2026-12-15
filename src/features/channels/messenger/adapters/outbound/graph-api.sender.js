import { setTimeout as sleep } from 'node:timers/promises';
import { ExternalServiceError } from '../../../../../shared/domain/errors.js';

export const MESSENGER_TEXT_LIMIT = 2000;

export function splitMessage(text, limit = MESSENGER_TEXT_LIMIT) {
  const chunks = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. ') + 1, window.lastIndexOf(' '));
    const index = cut > limit * 0.5 ? cut : limit;
    chunks.push(rest.slice(0, index).trim());
    rest = rest.slice(index).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export class GraphApiSender {
  constructor({ pageAccessToken, graphApiVersion, fetchImpl = fetch, wait = sleep, logger, maxAttempts = 3, baseUrl = 'https://graph.facebook.com' }) {
    this.pageAccessToken = pageAccessToken;
    this.url = `${baseUrl}/${graphApiVersion}/me`;
    this.fetch = fetchImpl;
    this.wait = wait;
    this.logger = logger;
    this.maxAttempts = maxAttempts;
  }

  async #post(path, body) {
    for (let attempt = 1; ; attempt += 1) {
      let response;
      try {
        response = await this.fetch(`${this.url}/${path}?access_token=${encodeURIComponent(this.pageAccessToken)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000)
        });
      } catch (error) {
        if (attempt >= this.maxAttempts) throw new ExternalServiceError('meta-graph', 'Falló la solicitud a la Graph API de Meta', { cause: error });
        await this.wait(2 ** attempt * 250);
        continue;
      }
      if (response.ok) return response.json();
      const retryable = response.status === 429 || response.status >= 500;
      const detail = await response.text().catch(() => '');
      if (!retryable || attempt >= this.maxAttempts) {
        throw new ExternalServiceError('meta-graph', `La Graph API de Meta respondió ${response.status}`, { cause: new Error(detail.slice(0, 500)) });
      }
      this.logger?.warn({ status: response.status, attempt }, 'reintento a la Graph API de Meta');
      await this.wait(2 ** attempt * 250);
    }
  }

  async setProfile(profile) {
    return this.#post('messenger_profile', profile);
  }

  async sendTyping(recipientId, on = true) {
    await this.#post('messages', { recipient: { id: recipientId }, sender_action: on ? 'typing_on' : 'typing_off' });
  }

  async sendText(recipientId, text) {
    for (const chunk of splitMessage(text)) {
      await this.#post('messages', { recipient: { id: recipientId }, messaging_type: 'RESPONSE', message: { text: chunk } });
    }
  }
}
