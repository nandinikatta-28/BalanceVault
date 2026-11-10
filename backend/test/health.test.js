import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { testRateLimiters } from '../test-utils/rate-limiters.js';

describe('health endpoints', () => {
  let app;

  before(() => {
    app = createApp({
      prisma: { $queryRaw: async () => [{ '?column?': 1 }] },
      redis: { ping: async () => 'PONG' },
      config: {},
      rateLimiters: testRateLimiters
    });
  });

  after(() => app?.locals?.server?.close());

  it('reports liveness without checking dependencies', async () => {
    const response = await request(app).get('/health/live');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it('reports readiness when database and Redis respond', async () => {
    const response = await request(app).get('/health/ready');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, {
      status: 'ok',
      dependencies: { database: 'ok', redis: 'ok' }
    });
  });

  it('returns unavailable without exposing dependency errors', async () => {
    const unavailableApp = createApp({
      prisma: { $queryRaw: async () => { throw new Error('database details'); } },
      redis: { ping: async () => 'PONG' },
      config: {},
      rateLimiters: testRateLimiters
    });
    const response = await request(unavailableApp).get('/health/ready');

    assert.equal(response.status, 503);
    assert.deepEqual(response.body, {
      status: 'unavailable',
      dependencies: { database: 'unavailable', redis: 'ok' }
    });
  });
});