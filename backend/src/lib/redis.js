import Redis from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false
});

redis.on('error', (error) => {
  console.error(JSON.stringify({ level: 'error', event: 'redis_error', message: error.message }));
});