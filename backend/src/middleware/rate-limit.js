import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

function createRedisStore(redis, prefix) {
  let store;
  let configuration;

  function getStore() {
    if (!store) {
      store = new RedisStore({
        prefix,
        sendCommand: (...command) => redis.call(...command)
      });
      store.incrementScriptSha.catch(() => undefined);
      store.getScriptSha.catch(() => undefined);
      if (configuration) store.init(configuration);
    }
    return store;
  }

  return {
    init(options) {
      configuration = options;
      if (store) store.init(options);
    },
    increment(key) {
      return getStore().increment(key);
    },
    decrement(key) {
      return getStore().decrement(key);
    },
    resetKey(key) {
      return getStore().resetKey(key);
    },
    get(key) {
      return getStore().get(key);
    }
  };
}

export function createRateLimiters(redis, options = {}) {
  const storeFactory = options.storeFactory ?? ((prefix) => createRedisStore(redis, prefix));

  function createLimiter(prefix, limit) {
    return rateLimit({
      windowMs: options.windowMs ?? 15 * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      validate: { singleCount: false },
      store: storeFactory(prefix),
      handler: (request, response) => {
        response.status(429).json({ error: 'Too many requests', requestId: request.id });
      }
    });
  }

  return {
    api: createLimiter(`${options.prefix ?? 'balancevault'}:api:`, options.apiLimit ?? 300),
    auth: createLimiter(`${options.prefix ?? 'balancevault'}:auth:`, options.authLimit ?? 10)
  };
}