import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { assertBootstrapPermissions, bootstrapFirstAdmin } from '../services/bootstrap.service.js';

const schema = z.object({
  MIGRATION_DATABASE_URL: z.string().url(),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).max(128).optional()
}).superRefine((config, context) => {
  if ((config.BOOTSTRAP_ADMIN_EMAIL === undefined) !== (config.BOOTSTRAP_ADMIN_PASSWORD === undefined)) {
    context.addIssue({ code: 'custom', message: 'Bootstrap email and password must be configured together' });
  }
});

const parsedConfig = schema.safeParse(process.env);
if (!parsedConfig.success) {
  console.error(JSON.stringify({
    level: 'error',
    event: 'admin_bootstrap_configuration_invalid'
  }));
  process.exit(1);
}

const config = parsedConfig.data;
const prisma = new PrismaClient({
  datasources: { db: { url: config.MIGRATION_DATABASE_URL } }
});

try {
  await assertBootstrapPermissions(prisma);
  const result = await bootstrapFirstAdmin(prisma, {
    email: config.BOOTSTRAP_ADMIN_EMAIL,
    password: config.BOOTSTRAP_ADMIN_PASSWORD
  });
  console.log(JSON.stringify({ event: result.created ? 'first_admin_created' : 'first_admin_already_exists' }));
} catch (error) {
  console.error(JSON.stringify({
    level: 'error',
    event: 'admin_bootstrap_failed',
    errorName: error.name,
    errorCode: error.code
  }));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}