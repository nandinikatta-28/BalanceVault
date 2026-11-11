import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import Redis from 'ioredis';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createRateLimiters } from '../../src/middleware/rate-limit.js';

const redisUrl = process.env.TEST_REDIS_URL;
const redisTests = redisUrl ? describe : describe.skip;

redisTests('Redis-backed rate limiting', () => {
  let redis;
  let app;
  const prefix = `balancevault-integration-${process.pid}`;

  before(async () => {
    redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false
    });
    await redis.connect();
    app = createApp({
      prisma: { $queryRaw: async () => [{ '?column?': 1 }] },
      redis,
      config: {
        JWT_SECRET: 'integration-secret-that-is-long-enough',
        JWT_ISSUER: 'balancevault-integration',
        JWT_AUDIENCE: 'balancevault-integration-clients'
      },
      rateLimiters: createRateLimiters(redis, { prefix, apiLimit: 2, authLimit: 20, windowMs: 60_000 })
    });
  });

  after(async () => {
    try {
      const keys = await redis?.keys(`${prefix}:*`);
      if (keys?.length) await redis.del(...keys);
    } finally {
      redis?.disconnect();
    }
  });

  it('enforces a shared request quota through Redis', async () => {
    const first = await request(app).post('/api/auth/login').send({});
    const second = await request(app).post('/api/auth/login').send({});
    const third = await request(app).post('/api/auth/login').send({});

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(third.status, 429);
  });
});