import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createRateLimiters } from '../src/middleware/rate-limit.js';

class MemoryStore {
  records = new Map();

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const now = Date.now();
    let record = this.records.get(key);
    if (!record || record.resetTime.getTime() <= now) {
      record = { totalHits: 0, resetTime: new Date(now + this.windowMs) };
    }
    record.totalHits += 1;
    this.records.set(key, record);
    return record;
  }

  async decrement(key) {
    const record = this.records.get(key);
    if (record) record.totalHits -= 1;
  }

  async resetKey(key) {
    this.records.delete(key);
  }
}

describe('Redis rate limiting', () => {
  it('limits authentication requests and keeps health checks available', async () => {
    const app = createApp({
      prisma: { $queryRaw: async () => [{ '?column?': 1 }] },
      redis: { ping: async () => 'PONG' },
      config: {
        JWT_SECRET: 'test-secret-that-is-long-enough-to-use-safely',
        JWT_ISSUER: 'balancevault-test',
        JWT_AUDIENCE: 'balancevault-test-clients'
      },
      rateLimiters: createRateLimiters({}, {
        windowMs: 60_000,
        apiLimit: 20,
        authLimit: 2,
        storeFactory: () => new MemoryStore()
      })
    });

    const first = await request(app).post('/api/auth/login').send({});
    const second = await request(app).post('/api/auth/login').send({});
    const limited = await request(app).post('/api/auth/login').send({});
    const live = await request(app).get('/health/live');

    assert.equal(first.status, 400);
    assert.equal(second.status, 400);
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error, 'Too many requests');
    assert.equal(live.status, 200);
  });

  it('fails API requests closed with a structured error when Redis is unavailable', async () => {
    const app = createApp({
      prisma: { $queryRaw: async () => [{ '?column?': 1 }] },
      redis: {
        ping: async () => { throw new Error('redis unavailable'); },
        call: async () => { throw new Error('redis unavailable'); }
      },
      config: {
        JWT_SECRET: 'test-secret-that-is-long-enough-to-use-safely',
        JWT_ISSUER: 'balancevault-test',
        JWT_AUDIENCE: 'balancevault-test-clients'
      }
    });
    const response = await request(app).post('/api/auth/login').send({});

    assert.equal(response.status, 500);
    assert.equal(response.body.error, 'Internal server error');
  });
});