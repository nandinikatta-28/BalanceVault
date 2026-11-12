import { Router } from 'express';
import { z } from 'zod';
import { createAuthentication, requireRole } from '../middleware/authentication.js';
import { recordAuditEvent } from '../services/audit.service.js';
import { authenticateUser, createAccessToken } from '../services/auth.service.js';
import { createCustomerAccount, reviewOnboarding, setUserActive } from '../services/admin.service.js';

const loginSchema = z.object({
  email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0)
}).strict();

const userStatusSchema = z.object({ isActive: z.boolean() }).strict();
const createAccountSchema = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/).default('INR')
}).strict();
const onboardingQuerySchema = paginationSchema.extend({
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']).optional()
}).strict();
const reviewSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reviewNote: z.string().trim().max(500).optional()
}).strict().superRefine((value, context) => {
  if (value.decision === 'REJECTED' && !value.reviewNote) {
    context.addIssue({ code: 'custom', message: 'A review note is required when rejecting onboarding' });
  }
});

export function createAdminRouter({ prisma, config, authLimiter }) {
  const router = Router();

  router.post('/login', authLimiter, async (request, response) => {
    const input = loginSchema.parse(request.body);
    const user = await authenticateUser(prisma, input);
    if (user.role !== 'ADMIN') {
      const error = new Error('Invalid email or password');
      error.status = 401;
      throw error;
    }

    await recordAuditEvent(prisma, {
      actorUserId: user.id,
      action: 'ADMIN_LOGIN',
      resourceType: 'user',
      resourceId: user.id
    });
    const accessToken = await createAccessToken(user, config);
    const { passwordHash, isActive, ...publicUser } = user;
    response.json({ user: publicUser, accessToken, tokenType: 'Bearer', expiresIn: 900 });
  });

  const authenticate = createAuthentication(prisma, config);
  router.use(authenticate, requireRole('ADMIN'));

  router.get('/users', async (request, response) => {
    const { limit, offset } = paginationSchema.parse(request.query);
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        skip: offset,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, displayName: true, role: true, isActive: true, createdAt: true }
      }),
      prisma.user.count()
    ]);
    response.json({ users, pagination: { limit, offset, total } });
  });

  router.patch('/users/:userId/status', async (request, response) => {
    const userId = z.string().uuid().parse(request.params.userId);
    const { isActive } = userStatusSchema.parse(request.body);
    const user = await setUserActive(prisma, request.auth, userId, isActive);
    response.json({ user });
  });
  router.post('/users/:userId/accounts', async (request, response) => {
    const userId = z.string().uuid().parse(request.params.userId);
    const { currency } = createAccountSchema.parse(request.body);

    const account = await createCustomerAccount(
      prisma,
      request.auth,
      userId,
      currency
    );

    response.status(201).json({ account });
  });

  router.get('/onboardings', async (request, response) => {
    const { limit, offset, status } = onboardingQuerySchema.parse(request.query);
    const where = status ? { status } : {};
    const [onboardings, total] = await Promise.all([
      prisma.onboarding.findMany({
        where,
        skip: offset,
        take: limit,
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          userId: true,
          firstName: true,
          lastName: true,
          status: true,
          submittedAt: true,
          createdAt: true,
          user: { select: { email: true, displayName: true } }
        }
      }),
      prisma.onboarding.count({ where })
    ]);
    response.json({ onboardings, pagination: { limit, offset, total } });
  });

  router.patch('/onboardings/:onboardingId/review', async (request, response) => {
    const onboardingId = z.string().uuid().parse(request.params.onboardingId);
    const input = reviewSchema.parse(request.body);
    const onboarding = await reviewOnboarding(
      prisma,
      request.auth,
      onboardingId,
      input.decision,
      input.reviewNote
    );
    response.json({ onboarding });
  });

  router.get('/audit-logs', async (request, response) => {
    const { limit, offset } = paginationSchema.parse(request.query);
    const [auditLogs, total] = await Promise.all([
      prisma.auditLog.findMany({
        skip: offset,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          actorUserId: true,
          action: true,
          resourceType: true,
          resourceId: true,
          metadata: true,
          createdAt: true
        }
      }),
      prisma.auditLog.count()
    ]);
    response.json({ auditLogs, pagination: { limit, offset, total } });
  });

  return router;
}