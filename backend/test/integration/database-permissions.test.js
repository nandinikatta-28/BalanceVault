import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { assertBootstrapPermissions } from '../../src/services/bootstrap.service.js';

const ownerUrl = process.env.TEST_OWNER_DATABASE_URL;
const runtimeUrl = process.env.TEST_RUNTIME_DATABASE_URL;
const databaseTests = ownerUrl && runtimeUrl ? describe : describe.skip;

databaseTests('PostgreSQL role permissions', () => {
  let owner;
  let runtime;

  before(async () => {
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient({ datasources: { db: { url: runtimeUrl } } });
    await Promise.all([owner.$connect(), runtime.$connect()]);
  });

  after(async () => {
    await Promise.allSettled([owner?.$disconnect(), runtime?.$disconnect()]);
  });

  it('accepts only the authorized owner role for administrator bootstrap', async () => {
    await assertBootstrapPermissions(owner);
  });

  it('prevents the runtime role from changing roles or tampering with audit records', async () => {
    const [privileges] = await runtime.$queryRaw`
      SELECT
        has_column_privilege(current_user, 'public.users', 'role', 'UPDATE') AS can_change_role,
        has_table_privilege(current_user, 'public.audit_logs', 'UPDATE') AS can_update_audit,
        has_table_privilege(current_user, 'public.audit_logs', 'DELETE') AS can_delete_audit
    `;

    assert.equal(privileges.can_change_role, false);
    assert.equal(privileges.can_update_audit, false);
    assert.equal(privileges.can_delete_audit, false);
    await assert.rejects(runtime.$executeRaw`UPDATE public.users SET "role" = 'ADMIN' WHERE FALSE`);
    await assert.rejects(runtime.$executeRaw`UPDATE public.audit_logs SET action = 'TAMPERED' WHERE FALSE`);
    await assert.rejects(runtime.$executeRaw`DELETE FROM public.audit_logs WHERE FALSE`);
  });
});