import pino from 'pino';

const redactPaths = [
  'req.headers.authorization',
  'req.headers["x-api-key"]',
  'req.headers["x-hub-signature-256"]',
  '*.password',
  '*.apiKey',
  '*.accessToken',
  '*.access_token',
  '*.phone',
  '*.address',
  '*.full_name',
  '*.fullName'
];

export function createPinoLogger({ level = 'info', pretty = false, name = 'ferreteria-chatbot', destination } = {}) {
  return pino({
    name,
    level,
    base: { service: name },
    redact: { paths: redactPaths, censor: '[redacted]' },
    transport: pretty ? { target: 'pino-pretty', options: { translateTime: 'SYS:standard', ignore: 'pid,hostname' } } : undefined
  }, destination);
}
