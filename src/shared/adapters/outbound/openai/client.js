import OpenAI from 'openai';

export function createOpenAIClient({ apiKey, timeoutMs = 30_000, maxRetries = 3, fetchImpl }) {
  return new OpenAI({ apiKey, timeout: timeoutMs, maxRetries, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
}
