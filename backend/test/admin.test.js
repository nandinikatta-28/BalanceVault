import assert from 'node:assert/strict';
import argon2 from 'argon2';
import { describe, it } from 'node:test';
import { createAccessToken } from '../src/services/auth.service.js';
import { createApp } from '../src/app.js';
import { testRateLimiters } from '../test-utils/rate-limiters.js';

const config = {
  JWT_SECRET: 'test-secret-that-is-long-enough-to-use-safely',
  JWT_ISSUER: 'balancevault-test',
  JWT_AUDIENCE: 'balancevault-test-clients'
};
const adminId = '00000000-0000-4000-8000-000000000001';
const userId = '00000000-0000-4000-8000-000000000002';
const onboardingId = '00000000-0000-4000-8000-000000000003';
const accountId = '00000000-0000-4000-8000-000000000004';

async function createHarness({ onboardingStatus = 'SUBMITTED' } = {}) {
  const users = [
    { id: adminId, email: 'admin@example.com', displayName: 'Admin', role: 'ADMIN', isActive: true, createdAt: new Date() },
    { id: userId, email: 'user@example.com', displayName: 'User', role: 'USER', isActive: true, createdAt: new Date() }
  ];
  const passwordHash = await argon2.hash('correct horse battery staple');
  users.forEach((user) => { user.passwordHash = passwordHash; });
  const onboarding = {
    id: onboardingId,
    userId,
    firstName: 'Ada',
    lastName: 'Lovelace',
    status: onboardingStatus,
    createdAt: new Date(),
    submittedAt: new Date(),
    user: { email: 'user@example.com', displayName: 'User' }
  };
  const logs = [];
  const account = {
    id: accountId,
    accountNumber: 'BVTESTACCOUNT00000001',
    ownerId: userId,
    balance: '0.00',
    currency: 'INR',
    status: 'ACTIVE',
    createdAt: new Date()
  };
  const prisma = {
    $queryRaw: async (query) => {
  if (query[0].includes('create_customer_account')) {
    return [{ accountId }];
  }
  return [{ '?column?': 1 }];
},
    $transaction: async (operation) => operation(prisma),
    user: {
      findUnique: async ({ where }) => users.find((user) => user.id === where.id || user.email === where.email) ?? null,
      findMany: async () => users,
      count: async () => users.length,
      updateMany: async ({ where, data }) => {
        const user = users.find((item) => item.id === where.id);
        if (!user) return { count: 0 };
        Object.assign(user, data);
        return { count: 1 };
      }
    },
    onboarding: {
      findUnique: async ({ where }) => where.id === onboardingId ? onboarding : null,
      findMany: async () => [onboarding],
      count: async () => 1,
      updateMany: async ({ where, data }) => {
        if (where.id !== onboarding.id || where.status !== onboarding.status) return { count: 0 };
        Object.assign(onboarding, data);
        return { count: 1 };
      }
    },
    account: {
      findUnique: async ({ where }) => where.id === accountId ? account : null
    },
    auditLog: {
      create: async ({ data }) => logs.push(data),
      findMany: async () => logs,
      count: async () => logs.length
    }
  };
  const app = createApp({
    prisma,
    redis: { ping: async () => 'PONG' },
    config,
    rateLimiters: testRateLimiters
  });
  return { app, users, logs, onboarding };
}

async function tokenFor(user) {
  return createAccessToken(user, config);
}

describe('administrator APIs', () => {
  it('allows administrator login and rejects normal users from admin login', async () => {
    const { app } = await createHarness();
    const adminLogin = await import('supertest').then(({ default: request }) => request(app)
      .post('/api/admin/login')
      .send({ email: 'admin@example.com', password: 'correct horse battery staple' }));
    const userLogin = await import('supertest').then(({ default: request }) => request(app)
      .post('/api/admin/login')
      .send({ email: 'user@example.com', password: 'correct horse battery staple' }));

    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.role, 'ADMIN');
    assert.equal(userLogin.status, 401);
  });


  it('rejects unauthenticated and non-admin access', async () => {
    const { app, users } = await createHarness();
    const normalToken = await tokenFor(users.find((user) => user.id === userId));
    const noToken = await (await import('supertest')).default(app).get('/api/admin/users');
    const normalUser = await (await import('supertest')).default(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${normalToken}`);

    assert.equal(noToken.status, 401);
    assert.equal(normalUser.status, 403);
  });

  it('allows admins to manage users, review onboarding, and read but not alter audit logs', async () => {
    const { app, users, logs, onboarding } = await createHarness();
    const adminToken = await tokenFor(users.find((user) => user.id === adminId));
    const request = (await import('supertest')).default;
    const auth = { Authorization: `Bearer ${adminToken}` };
    const usersResponse = await request(app).get('/api/admin/users').set(auth);
    const disableResponse = await request(app)
      .patch(`/api/admin/users/${userId}/status`)
      .set(auth)
      .send({ isActive: false });
    const reviewResponse = await request(app)
      .patch(`/api/admin/onboardings/${onboardingId}/review`)
      .set(auth)
      .send({ decision: 'APPROVED' });
    const auditResponse = await request(app).get('/api/admin/audit-logs').set(auth);
    const tamperResponse = await request(app).delete('/api/admin/audit-logs').set(auth);

    assert.equal(usersResponse.status, 200);
    assert.equal(disableResponse.status, 200);
    assert.equal(disableResponse.body.user.isActive, false);
    assert.equal(reviewResponse.status, 200);
    assert.equal(reviewResponse.body.onboarding.status, 'APPROVED');
    assert.equal(auditResponse.status, 200);
    assert.equal(tamperResponse.status, 404);
    assert.deepEqual(logs.map((event) => event.action), ['USER_DEACTIVATED', 'ONBOARDING_APPROVED']);
    assert.equal(onboarding.reviewerId, adminId);
  });

  it('prevents administrators from disabling themselves', async () => {
    const { app, users } = await createHarness();
    const adminToken = await tokenFor(users.find((user) => user.id === adminId));
    const response = await (await import('supertest')).default(app)
      .patch(`/api/admin/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });

    assert.equal(response.status, 409);
  });
  it('allows an administrator to create an account for an approved customer', async () => {
    const { app, users } = await createHarness({ onboardingStatus: 'APPROVED' });
    const adminToken = await tokenFor(users.find((user) => user.id === adminId));

    const response = await (await import('supertest')).default(app)
      .post(`/api/admin/users/${userId}/accounts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ currency: 'INR' });

    assert.equal(response.status, 201);
    assert.equal(response.body.account.ownerId, userId);
    assert.equal(response.body.account.balance, '0.00');
    assert.equal(response.body.account.currency, 'INR');
    assert.equal(response.body.account.status, 'ACTIVE');
  });

  it('rejects normal users from creating customer accounts', async () => {
    const { app, users } = await createHarness({ onboardingStatus: 'APPROVED' });
    const userToken = await tokenFor(users.find((user) => user.id === userId));

    const response = await (await import('supertest')).default(app)
      .post(`/api/admin/users/${userId}/accounts`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ currency: 'INR' });

    assert.equal(response.status, 403);
  });
});