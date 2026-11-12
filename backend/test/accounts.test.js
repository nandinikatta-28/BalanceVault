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
const firstUserId = '00000000-0000-4000-8000-000000000001';
const secondUserId = '00000000-0000-4000-8000-000000000002';
async function tokenFor(userId) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setExpirationTime('15m')
    .sign(new TextEncoder().encode(config.JWT_SECRET));
}
function createHarness() {
  const accounts = [
    {
      id: 'account-1',
      accountNumber: 'BV100001',
      ownerId: firstUserId,
      balance: '5000.00',
      currency: 'INR',
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01')
    },
    {
      id: 'account-2',
      accountNumber: 'BV100002',
      ownerId: secondUserId,
      balance: '9000.00',
      currency: 'INR',
      status: 'ACTIVE',
      createdAt: new Date('2026-01-02')
    }
  ];
  const prisma = {
    user: {
      findUnique: async ({ where }) => {
        const id = where.id;
        return [firstUserId, secondUserId].includes(id)
          ? {
              id,
              email: `${id}@example.com`,
              displayName: 'Test User',
              role: 'USER',
              isActive: true,
              createdAt: new Date()
            }
          : null;
      }
    },
    account: {
      findMany: async ({ where }) =>
        accounts
          .filter((account) => account.ownerId === where.ownerId)
          .map(({ ownerId, ...account }) => account)
    }
  };
  return createApp({
    prisma,
    redis: { ping: async () => 'PONG' },
    config,
    rateLimiters: testRateLimiters
  });
}
describe('customer accounts API', () => {
  it('rejects unauthenticated account requests', async () => {
    const app = createHarness();
    const response = await request(app).get('/api/accounts');
    assert.equal(response.status, 401);
  });
  it('returns only accounts belonging to the authenticated user', async () => {
    const app = createHarness();
    const token = await tokenFor(firstUserId);
    const response = await request(app)
      .get('/api/accounts')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.accounts.length, 1);
    assert.equal(response.body.accounts[0].id, 'account-1');
    assert.equal(response.body.accounts[0].accountNumber, 'BV100001');
    assert.equal(response.body.accounts[0].balance, '5000.00');
    assert.equal(response.body.accounts[0].currency, 'INR');
    assert.equal(response.body.accounts[0].status, 'ACTIVE');
    assert.equal(response.body.accounts[0].ownerId, undefined);
    assert.equal(
      response.body.accounts.some((account) => account.id === 'account-2'),
      false
    );
  });
});
