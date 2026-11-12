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
const userId = '00000000-0000-4000-8000-000000000001';
const senderId = '00000000-0000-4000-8000-000000000002';
const receiverId = '00000000-0000-4000-8000-000000000003';
const transferId = '00000000-0000-4000-8000-000000000004';
async function tokenFor(id) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setExpirationTime('15m')
    .sign(new TextEncoder().encode(config.JWT_SECRET));
}
function createHarness(role = 'USER') {
  let databaseCalls = 0;
  let historyQuery;
  const prisma = {
    user: {
      findUnique: async ({ where }) =>
        where.id === userId
          ? {
              id: userId,
              email: 'test@example.com',
              displayName: 'Test User',
              role,
              isActive: true,
              createdAt: new Date()
            }
          : null
    },
    $queryRaw: async () => {
      databaseCalls += 1;
      return [{ transferId }];
    },
    transfer: {
      findMany: async (query) => {
        historyQuery = query;
        return [];
      },
      findUnique: async () => ({
        id: transferId,
        senderAccountId: senderId,
        receiverAccountId: receiverId,
        amount: '100.00',
        currency: 'INR',
        status: 'COMPLETED',
        createdAt: new Date(),
        ledgerEntries: [
          { accountId: senderId, entryType: 'DEBIT', amount: '100.00', currency: 'INR' },
          { accountId: receiverId, entryType: 'CREDIT', amount: '100.00', currency: 'INR' }
        ]
      })
    }
  };
  const app = createApp({
    prisma,
    redis: { ping: async () => 'PONG' },
    config,
    rateLimiters: testRateLimiters
  });
  return { app, getDatabaseCalls: () => databaseCalls, getHistoryQuery: () => historyQuery };
}
const validBody = {
  senderAccountId: senderId,
  receiverAccountId: receiverId,
  amount: '100.00',
  currency: 'INR'
};
describe('customer transfers API', () => {
  it('rejects unauthenticated transfer requests', async () => {
    const { app } = createHarness();
    const response = await request(app)
      .post('/api/transfers')
      .send(validBody);
    assert.equal(response.status, 401);
  });
  it('rejects administrators initiating customer transfers', async () => {
    const { app } = createHarness('ADMIN');
    const token = await tokenFor(userId);
    const response = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'admin-test-1')
      .send(validBody);
    assert.equal(response.status, 403);
  });
  it('rejects zero transfer amounts', async () => {
    const { app, getDatabaseCalls } = createHarness();
    const token = await tokenFor(userId);
    const response = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'zero-test-1')
      .send({ ...validBody, amount: '0.00' });
    assert.equal(response.status, 400);
    assert.equal(getDatabaseCalls(), 0);
  });
  it('rejects missing idempotency keys', async () => {
    const { app, getDatabaseCalls } = createHarness();
    const token = await tokenFor(userId);
    const response = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send(validBody);
    assert.equal(response.status, 400);
    assert.equal(getDatabaseCalls(), 0);
  });
  it('executes a valid authenticated transfer', async () => {
    const { app, getDatabaseCalls } = createHarness();
    const token = await tokenFor(userId);
    const response = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'transfer-test-1')
      .send(validBody);
    assert.equal(response.status, 201);
    assert.equal(response.body.transfer.id, transferId);
    assert.equal(response.body.transfer.status, 'COMPLETED');
    assert.equal(response.body.transfer.ledgerEntries.length, 2);
    assert.equal(getDatabaseCalls(), 1);
  });  it('returns transfer history scoped to the authenticated user', async () => {
    const { app, getHistoryQuery } = createHarness();
    const token = await tokenFor(userId);
    const response = await request(app)
      .get('/api/transfers')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.transfers, []);
    const query = getHistoryQuery();
    assert.ok(query);
    assert.equal(query.take, 50);
    assert.equal(query.orderBy.createdAt, 'desc');
    assert.equal(query.where.OR.length, 2);
    assert.equal(query.where.OR[0].sender.is.ownerId, userId);
    assert.equal(query.where.OR[1].receiver.is.ownerId, userId);
  });
});
