import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertBootstrapPermissions, bootstrapFirstAdmin } from '../src/services/bootstrap.service.js';

describe('first administrator bootstrap', () => {
  it('requires the dedicated migration-owner role and admin creation privileges', async () => {
    await assert.rejects(
      assertBootstrapPermissions({
        $queryRaw: async () => [{
          role: 'balancevault_app',
          can_insert_users: true,
          can_assign_roles: false,
          can_write_audit: true
        }]
      }),
      /authorized balancevault_owner/
    );
  });

  it('creates exactly one administrator and audit event inside the transaction', async () => {
    let admins = 0;
    const auditEvents = [];
    const prisma = {
      $transaction: async (operation, options) => {
        assert.equal(options.isolationLevel, 'Serializable');
        return operation({
          $queryRaw: async () => [],
          user: {
            count: async () => admins,
            create: async ({ data }) => {
              admins += 1;
              assert.equal(data.role, 'ADMIN');
              assert.equal(data.email, 'first-admin@example.com');
              assert.match(data.passwordHash, /^\$argon2id\$/);
              return { id: 'first-admin-id' };
            }
          },
          auditLog: { create: async ({ data }) => auditEvents.push(data) }
        });
      }
    };
    const credentials = { email: ' First-Admin@Example.com ', password: 'a unique secure password' };

    const first = await bootstrapFirstAdmin(prisma, credentials);
    const second = await bootstrapFirstAdmin(prisma, credentials);

    assert.deepEqual(first, { created: true });
    assert.deepEqual(second, { created: false });
    assert.equal(admins, 1);
    assert.equal(auditEvents.length, 1);
    assert.equal(auditEvents[0].action, 'ADMIN_BOOTSTRAPPED');
  });

  it('refuses to create an administrator without bootstrap credentials', async () => {
    const prisma = {
      $transaction: async (operation) => operation({
        $queryRaw: async () => [],
        user: { count: async () => 0 }
      })
    };

    await assert.rejects(bootstrapFirstAdmin(prisma, {}), /are required when no administrator exists/);
  });
});