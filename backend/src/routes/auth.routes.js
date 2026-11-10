import { Router } from 'express';
import { z } from 'zod';
import { createAuthentication } from '../middleware/authentication.js';
import { recordAuditEvent } from '../services/audit.service.js';
import { authenticateUser, createAccessToken, registerUser } from '../services/auth.service.js';

const registrationSchema = z.object({
  email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(1).max(120)
}).strict();

const loginSchema = z.object({
  email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();

export function createAuthRouter({ prisma, config, authLimiter }) {
  const router = Router();
  const authenticate = createAuthentication(prisma, config);

  router.post('/register', authLimiter, async (request, response) => {
    const input = registrationSchema.parse(request.body);
    const user = await registerUser(prisma, input);
    const accessToken = await createAccessToken(user, config);

    response.status(201).json({ user, accessToken, tokenType: 'Bearer', expiresIn: 900 });
  });

  router.post('/login', authLimiter, async (request, response) => {
    const input = loginSchema.parse(request.body);
    const user = await authenticateUser(prisma, input);
    await recordAuditEvent(prisma, {
      actorUserId: user.id,
      action: 'USER_LOGIN',
      resourceType: 'user',
      resourceId: user.id
    });
    const accessToken = await createAccessToken(user, config);
    const { passwordHash, isActive, ...publicUser } = user;

    response.status(200).json({ user: publicUser, accessToken, tokenType: 'Bearer', expiresIn: 900 });
  });

  router.get('/me', authenticate, (request, response) => {
    const { isActive, ...user } = request.auth;
    response.json({ user });
  });

  return router;
}