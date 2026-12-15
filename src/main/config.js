import { z } from '../shared/application/validation.js';

const port = z.coerce.number().int().min(1).max(65535);
const optionalText = z.string().trim().optional().default('');

const sections = {
  app: z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: port.default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    API_KEY: z.string().min(12),
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10000).default(60),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    TZ_BUSINESS: z.string().default('America/Lima'),
    HISTORY_LIMIT: z.coerce.number().int().min(2).max(100).default(20),
    AGENT_MAX_ITERATIONS: z.coerce.number().int().min(1).max(10).default(5)
  }),
  mysql: z.object({
    DB_DRIVER: z.enum(['mysql']).default('mysql'),
    MYSQL_HOST: z.string().min(1),
    MYSQL_PORT: port.default(3306),
    MYSQL_DATABASE: z.string().regex(/^[A-Za-z0-9_]+$/),
    MYSQL_USER: z.string().min(1),
    MYSQL_PASSWORD: z.string().min(1),
    MYSQL_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    MYSQL_LOCK_POOL_SIZE: z.coerce.number().int().min(1).max(500).default(30),
    MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: z.stringbool().default(true)
  }),
  migrations: z.object({
    MYSQL_MIGRATION_USER: z.string().min(1),
    MYSQL_MIGRATION_PASSWORD: z.string().min(1)
  }),
  qdrant: z.object({
    VECTOR_DRIVER: z.enum(['qdrant']).default('qdrant'),
    QDRANT_URL: z.url(),
    QDRANT_API_KEY: optionalText,
    QDRANT_COLLECTION: z.string().min(1).default('ferreteria_knowledge'),
    KNOWLEDGE_SCORE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.4),
    PRODUCT_SCORE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.3)
  }),
  openai: z.object({
    LLM_DRIVER: z.enum(['openai']).default('openai'),
    OPENAI_API_KEY: z.string().min(10),
    OPENAI_MODEL: z.string().min(1),
    OPENAI_EMBEDDING_MODEL: z.string().min(1).default('text-embedding-3-small'),
    OPENAI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536)
  }),
  orders: z.object({
    PAYMENT_INSTRUCTIONS: optionalText,
    PAYMENT_EXPIRY_HOURS: z.coerce.number().int().min(1).max(720).default(2),
    RETURN_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(7)
  }),
  meta: z.object({
    PAGE_ACCESS_TOKEN: optionalText,
    APP_SECRET: optionalText,
    VERIFY_TOKEN: optionalText,
    GRAPH_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v27.0')
  })
};

function shape(name, values) {
  switch (name) {
    case 'app':
      return {
        env: values.NODE_ENV,
        isProduction: values.NODE_ENV === 'production',
        port: values.PORT,
        logLevel: values.LOG_LEVEL,
        apiKey: values.API_KEY,
        rateLimitPerMinute: values.RATE_LIMIT_PER_MINUTE,
        trustProxyHops: values.TRUST_PROXY_HOPS,
        businessTimeZone: values.TZ_BUSINESS,
        historyLimit: values.HISTORY_LIMIT,
        agentMaxIterations: values.AGENT_MAX_ITERATIONS
      };
    case 'mysql':
      return {
        driver: values.DB_DRIVER,
        host: values.MYSQL_HOST,
        port: values.MYSQL_PORT,
        database: values.MYSQL_DATABASE,
        user: values.MYSQL_USER,
        password: values.MYSQL_PASSWORD,
        poolSize: values.MYSQL_POOL_SIZE,
        lockPoolSize: values.MYSQL_LOCK_POOL_SIZE,
        allowPublicKeyRetrieval: values.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL
      };
    case 'migrations':
      return { user: values.MYSQL_MIGRATION_USER, password: values.MYSQL_MIGRATION_PASSWORD };
    case 'qdrant':
      return {
        driver: values.VECTOR_DRIVER,
        url: values.QDRANT_URL,
        apiKey: values.QDRANT_API_KEY || undefined,
        collection: values.QDRANT_COLLECTION,
        scoreThreshold: values.KNOWLEDGE_SCORE_THRESHOLD,
        productScoreThreshold: values.PRODUCT_SCORE_THRESHOLD
      };
    case 'openai':
      return {
        driver: values.LLM_DRIVER,
        apiKey: values.OPENAI_API_KEY,
        model: values.OPENAI_MODEL,
        embeddingModel: values.OPENAI_EMBEDDING_MODEL,
        embeddingDimensions: values.OPENAI_EMBEDDING_DIMENSIONS
      };
    case 'orders':
      return { paymentInstructions: values.PAYMENT_INSTRUCTIONS, paymentExpiryHours: values.PAYMENT_EXPIRY_HOURS, returnWindowDays: values.RETURN_WINDOW_DAYS };
    case 'meta':
      return {
        pageAccessToken: values.PAGE_ACCESS_TOKEN,
        appSecret: values.APP_SECRET,
        verifyToken: values.VERIFY_TOKEN,
        graphApiVersion: values.GRAPH_API_VERSION,
        enabled: Boolean(values.PAGE_ACCESS_TOKEN && values.APP_SECRET && values.VERIFY_TOKEN)
      };
    default:
      throw new Error(`Sección de configuración desconocida: ${name}`);
  }
}

export function loadConfig(names = Object.keys(sections), env = process.env) {
  const config = {};
  const issues = [];
  for (const name of names) {
    const result = sections[name].safeParse(env);
    if (result.success) {
      config[name] = shape(name, result.data);
    } else {
      for (const issue of result.error.issues) {
        issues.push(`${issue.path.join('.')}: ${issue.message}`);
      }
    }
  }
  if (issues.length > 0) {
    throw new Error(`Configuración inválida:\n  ${issues.join('\n  ')}`);
  }
  return Object.freeze(config);
}
