// Configuration factory — centralises all env var reads so the rest of
// the application never calls process.env directly. This makes it easy
// to validate, type, and swap configuration sources in the future.
export default () => ({
  app: {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '3000', 10),
    apiPrefix: process.env.API_PREFIX || 'api/v1',
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    maxTokens: parseInt(process.env.OPENAI_MAX_TOKENS || '2048', 10),
  },
  integrations: {
    shopify: {
      apiKey: process.env.SHOPIFY_API_KEY,
      apiSecret: process.env.SHOPIFY_API_SECRET,
      storeDomain: process.env.SHOPIFY_STORE_DOMAIN,
      apiVersion: process.env.SHOPIFY_API_VERSION || '2024-01',
      webhookSecret: process.env.SHOPIFY_WEBHOOK_SECRET,
    },
    medusa: {
      backendUrl: process.env.MEDUSA_BACKEND_URL || 'http://localhost:9000',
      apiKey: process.env.MEDUSA_API_KEY,
    },
  },
  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL || '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
});
