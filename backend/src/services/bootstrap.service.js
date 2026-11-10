import argon2 from 'argon2';
import { recordAuditEvent } from './audit.service.js';

export async function assertBootstrapPermissions(prisma) {
  const [permissions] = await prisma.$queryRaw`
    SELECT
      current_user AS role,
      has_table_privilege(current_user, 'public.users', 'INSERT') AS can_insert_users,
      has_column_privilege(current_user, 'public.users', 'role', 'INSERT') AS can_assign_roles,
      has_table_privilege(current_user, 'public.audit_logs', 'INSERT') AS can_write_audit
  `;

  if (
    permissions?.role !== 'balancevault_owner'
    || !permissions.can_insert_users
    || !permissions.can_assign_roles
    || !permissions.can_write_audit
  ) {
    throw new Error('Bootstrap requires the authorized balancevault_owner database role and privileges');
  }
}

export async function bootstrapFirstAdmin(prisma, credentials) {
  return prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('balancevault:first-admin-bootstrap'))`;
    const administratorCount = await transaction.user.count({ where: { role: 'ADMIN' } });
    if (administratorCount > 0) {
      return { created: false };
    }

    if (!credentials.email || !credentials.password) {
      throw new Error('Bootstrap admin email and password are required when no administrator exists');
    }

    const email = credentials.email.trim().toLowerCase();
    const passwordHash = await argon2.hash(credentials.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });
    const user = await transaction.user.create({
      data: {
        email,
        displayName: 'Administrator',
        passwordHash,
        role: 'ADMIN'
      },
      select: { id: true }
    });
    await recordAuditEvent(transaction, {
      actorUserId: user.id,
      action: 'ADMIN_BOOTSTRAPPED',
      resourceType: 'user',
      resourceId: user.id
    });

    return { created: true };
  }, { isolationLevel: 'Serializable' });
}