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
  const onboardings = new Map();
  const events = [];
  let nextId = 0;
  const prisma = {
    $queryRaw: async () => [{ '?column?': 1 }],
    onboarding: {
      findUnique: async ({ where }) => onboardings.get(where.userId) ?? null
    },
    $transaction: async (operation) => operation({
      onboarding: {
        findUnique: async ({ where }) => onboardings.get(where.userId) ?? null,
        create: async ({ data }) => {
          const record = {
            id: `onboarding-${++nextId}`,
            ...data,
            status: 'DRAFT',
            submittedAt: null,
            reviewedAt: null,
            reviewNote: null,
            createdAt: new Date(),
            updatedAt: new Date()
          };
          onboardings.set(data.userId, record);
          return record;
        },
        updateMany: async ({ where, data }) => {
          const record = onboardings.get(where.userId);
          const allowed = Array.isArray(where.status)
            ? where.status.includes(record?.status)
            : where.status === record?.status;
          if (!record || !allowed) return { count: 0 };
          Object.assign(record, data);
          return { count: 1 };
        }
      },
      auditLog: { create: async ({ data }) => events.push(data) }
    }),
    user: {
      findUnique: async ({ where }) => {
        const id = where.id;
        return [firstUserId, secondUserId].includes(id)
          ? { id, email: `${id}@example.com`, displayName: 'Test User', role: 'USER', isActive: true }
          : null;
      }
    }
  };

  return {
    app: createApp({
      prisma,
      redis: { ping: async () => 'PONG' },
      config,
      rateLimiters: testRateLimiters
    }),
    onboardings,
    events
  };
}

const validInput = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  phone: '+1 555 123 4567',
  dateOfBirth: '1990-12-10',
  addressLine1: '10 Example Street',
  city: 'London',
  region: 'Greater London',
  postalCode: 'N1 1AA',
  countryCode: 'gb'
};

describe('account onboarding', () => {
  it('saves and submits the authenticated user onboarding record', async () => {
    const { app, events } = createHarness();
    const authorization = `Bearer ${await tokenFor(firstUserId)}`;
    const saved = await request(app)
      .put('/api/onboarding/me')
      .set('Authorization', authorization)
      .send(validInput);
    const submitted = await request(app)
      .post('/api/onboarding/me/submit')
      .set('Authorization', authorization);

    assert.equal(saved.status, 200);
    assert.equal(saved.body.onboarding.status, 'DRAFT');
    assert.equal(saved.body.onboarding.countryCode, 'GB');
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.onboarding.status, 'SUBMITTED');
    assert.deepEqual(events.map((event) => event.action), ['ONBOARDING_SAVED', 'ONBOARDING_SUBMITTED']);
    assert.deepEqual(events[0].metadata, {});
  });

  it('does not expose another account onboarding record', async () => {
    const { app } = createHarness();
    const firstAuthorization = `Bearer ${await tokenFor(firstUserId)}`;
    const secondAuthorization = `Bearer ${await tokenFor(secondUserId)}`;
    await request(app).put('/api/onboarding/me').set('Authorization', firstAuthorization).send(validInput);

    const response = await request(app).get('/api/onboarding/me').set('Authorization', secondAuthorization);

    assert.equal(response.status, 404);
    assert.equal(response.body.error, 'Onboarding record not found');
  });

  it('rejects invalid and client-controlled onboarding fields', async () => {
    const { app } = createHarness();
    const response = await request(app)
      .put('/api/onboarding/me')
      .set('Authorization', `Bearer ${await tokenFor(firstUserId)}`)
      .send({ ...validInput, dateOfBirth: 'tomorrow', userId: secondUserId });

    assert.equal(response.status, 400);
    assert.equal(response.body.error, 'Invalid request');
  });
});