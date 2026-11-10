import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SignJWT } from 'jose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { testRateLimiters } from '../test-utils/rate-limiters.js';

const config = {
  JWT_SECRET: 'test-secret-that-is-long-enough-to-use-safely',
  JWT_ISSUER: 'balancevault-test',
  JWT_AUDIENCE: 'balancevault-test-clients'
};

function createHarness() {
  const users = new Map();
  const events = [];
  const prisma = {
    $queryRaw: async () => [{ '?column?': 1 }],
    $transaction: async (operation) => operation({
      user: {
        create: async ({ data }) => {
          const user = {
            id: '00000000-0000-4000-8000-000000000001',
            ...data,
            role: 'USER',
            isActive: true,
            createdAt: new Date()
          };
          users.set(user.email, user);
          users.set(user.id, user);
          return {
            id: user.id,
            email: user.email,
            displayName: user.displayName,
            role: user.role,
            createdAt: user.createdAt
          };
        }
      },
      auditLog: { create: async ({ data }) => events.push(data) }
    }),
    user: {
      findUnique: async ({ where }) => users.get(where.email ?? where.id) ?? null
    },
    auditLog: { create: async ({ data }) => events.push(data) }
  };

  return {
    app: createApp({
      prisma,
      redis: { ping: async () => 'PONG' },
      config,
      rateLimiters: testRateLimiters
    }),
    users,
    events
  };
}

describe('authentication', () => {
  it('registers a standard user and writes an audit event atomically', async () => {
    const { app, users, events } = createHarness();
    const response = await request(app).post('/api/auth/register').send({
      email: '  Test@Example.com ',
      password: 'a long test password',
      displayName: 'Test User'
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'USER');
    assert.equal(response.body.user.email, 'test@example.com');
    assert.equal('passwordHash' in response.body.user, false);
    assert.equal(users.get('test@example.com').passwordHash.startsWith('$argon2id$'), true);
    assert.equal(events[0].action, 'USER_REGISTERED');
    assert.deepEqual(events[0].metadata, {});
  });

  it('rejects attempts to choose an administrator role during registration', async () => {
    const { app } = createHarness();
    const response = await request(app).post('/api/auth/register').send({
      email: 'test@example.com',
      password: 'a long test password',
      displayName: 'Test User',
      role: 'ADMIN'
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error, 'Invalid request');
  });

  it('authenticates and protects the current-user endpoint', async () => {
    const { app } = createHarness();
    await request(app).post('/api/auth/register').send({
      email: 'test@example.com',
      password: 'a long test password',
      displayName: 'Test User'
    });

    const login = await request(app).post('/api/auth/login').send({
      email: 'test@example.com',
      password: 'a long test password'
    });
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    assert.equal(login.status, 200);
    assert.equal(response.status, 200);
    assert.equal(response.body.user.email, 'test@example.com');
  });

  it('rejects missing and invalid credentials without disclosing user existence', async () => {
    const { app } = createHarness();
    const missing = await request(app).get('/api/auth/me');
    const invalid = await request(app).post('/api/auth/login').send({
      email: 'unknown@example.com',
      password: 'incorrect password'
    });

    assert.equal(missing.status, 401);
    assert.equal(invalid.status, 401);
    assert.equal(invalid.body.error, 'Invalid email or password');
  });

  it('reports database failures as service errors rather than invalid credentials', async () => {
    const app = createApp({
      prisma: { user: { findUnique: async () => { throw new Error('database unavailable'); } } },
      redis: { ping: async () => 'PONG' },
      config,
      rateLimiters: testRateLimiters
    });
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-4000-8000-000000000001')
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(config.JWT_SECRET));
    const response = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 500);
    assert.equal(response.body.error, 'Internal server error');
  });
});