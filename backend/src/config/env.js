import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  FRONTEND_ORIGIN: z.string().url().optional(),
  DATABASE_URL: z.string().url(),
  MIGRATION_DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().min(1).default('balancevault-api'),
  JWT_AUDIENCE: z.string().min(1).default('balancevault-clients'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).optional()
}).superRefine((env, context) => {
  const hasEmail = env.BOOTSTRAP_ADMIN_EMAIL !== undefined;
  const hasPassword = env.BOOTSTRAP_ADMIN_PASSWORD !== undefined;

  if (hasEmail !== hasPassword) {
    context.addIssue({
      code: 'custom',
      message: 'Bootstrap email and password must be configured together.'
    });
  }
});

export const env = envSchema.parse(process.env);