import OpenAI from 'openai';

export function createOpenAIClient({ apiKey, timeoutMs = 30_000, maxRetries = 3 }) {
  return new OpenAI({ apiKey, timeout: timeoutMs, maxRetries });
}
