import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { toLocalDateTime } from '../../src/shared/application/local-datetime.js';

export const silentLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {},
  child() {
    return silentLogger;
  }
};

export function recordingLogger() {
  const entries = [];
  const logger = {
    entries,
    debug: (data, msg) => entries.push({ level: 'debug', data, msg }),
    info: (data, msg) => entries.push({ level: 'info', data, msg }),
    warn: (data, msg) => entries.push({ level: 'warn', data, msg }),
    error: (data, msg) => entries.push({ level: 'error', data, msg }),
    fatal: (data, msg) => entries.push({ level: 'fatal', data, msg }),
    child: () => logger
  };
  return logger;
}

export class FixedClock {
  constructor(localDateTime, timeZone = 'America/Lima') {
    this.set(localDateTime);
    this.timeZone = timeZone;
  }

  set(localDateTime) {
    this.localDateTime = localDateTime;
  }

  now() {
    return new Date(`${this.localDateTime.replace(' ', 'T')}-05:00`);
  }

  businessLocal() {
    const dateTime = toLocalDateTime(this.now(), this.timeZone ?? 'America/Lima');
    return { dateTime, date: dateTime.slice(0, 10), time: dateTime.slice(11, 16) };
  }
}

const STOP = new Set(['para', 'que', 'por', 'con', 'los', 'las', 'del', 'una', 'uno', 'unos', 'unas', 'the', 'pregunta', 'respuesta', 'vende', 'como', 'tiene', 'tienen']);

function terms(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOP.has(token))
    .map((token) => (token.length > 4 && token.endsWith('es') ? token.slice(0, -2) : token.length > 3 && token.endsWith('s') ? token.slice(0, -1) : token));
}

export class HashingEmbedder {
  constructor({ dimensions = 256 } = {}) {
    this.dimensions = dimensions;
    this.calls = 0;
    this.failing = false;
  }

  async embed(texts) {
    this.calls += 1;
    if (this.failing) throw new Error('embedder no disponible');
    return texts.map((text) => {
      const vector = new Array(this.dimensions).fill(0);
      for (const term of terms(text)) {
        const bucket = createHash('sha256').update(term).digest().readUInt32BE(0) % this.dimensions;
        vector[bucket] += 1;
      }
      return vector;
    });
  }
}

export function toolCall(name, args, callId = `call_${name}_${randomUUID().slice(0, 8)}`) {
  return { callId, name, arguments: JSON.stringify(args) };
}

export function llmResponse({ text = '', toolCalls = [] } = {}) {
  return {
    text,
    toolCalls,
    items: [
      ...(text ? [{ type: 'message', role: 'assistant', content: text }] : []),
      ...toolCalls.map((call) => ({ type: 'tool_call', ...call }))
    ],
    usage: { inputTokens: 10, outputTokens: 5 }
  };
}

export class ScriptedLlmClient {
  constructor(steps = []) {
    this.steps = [...steps];
    this.requests = [];
  }

  push(...steps) {
    this.steps.push(...steps);
  }

  async respond(request) {
    this.requests.push(structuredClone({ ...request, tools: request.tools.map((tool) => tool.name) }));
    const step = this.steps.shift();
    if (step === undefined) throw new Error('ScriptedLlmClient no tiene más pasos');
    if (step instanceof Error) throw step;
    if (typeof step === 'function') return step(request);
    if (step.delayMs) await sleep(step.delayMs);
    return llmResponse(step);
  }

  lastToolResult() {
    return this.lastToolResults().at(-1);
  }

  lastToolResults() {
    const last = this.requests.at(-1);
    return last.input.filter((item) => item.type === 'tool_result').map((item) => JSON.parse(item.output));
  }
}

export class RecordingChannelSender {
  constructor() {
    this.sent = [];
  }

  async sendText(recipientId, text) {
    this.sent.push({ type: 'text', recipientId, text });
  }

  async sendTyping(recipientId, on) {
    this.sent.push({ type: 'typing', recipientId, on });
  }
}
