import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/error-handler.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAccountsRouter } from './routes/accounts.routes.js';
import { createTransfersRouter } from './routes/transfers.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createRateLimiters } from './middleware/rate-limit.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createOnboardingRouter } from './routes/onboarding.routes.js';
import cors from 'cors';

export function createApp({ prisma, redis, config, rateLimiters }) {
  const app = express();
  const limits = rateLimiters ?? createRateLimiters(redis);

  app.disable('x-powered-by');
  app.use(cors({
    origin: config.FRONTEND_ORIGIN ?? false
  }));
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use((request, response, next) => {
    const requestId = request.get('x-request-id');
    request.id = requestId && /^[a-zA-Z0-9._-]{1,128}$/.test(requestId)
      ? requestId
      : randomUUID();
    response.set('x-request-id', request.id);
    next();
  });
  app.use(createHealthRouter({ prisma, redis }));
  app.use('/api', limits.api);
  app.use('/api/auth', createAuthRouter({ prisma, config, authLimiter: limits.auth }));
  app.use('/api/onboarding', createOnboardingRouter({ prisma, config }));
  app.use('/api/admin', createAdminRouter({ prisma, config, authLimiter: limits.auth }));
  app.use('/api/accounts', createAccountsRouter({ prisma, config }));
  app.use('/api/transfers', createTransfersRouter({ prisma, config }));
  app.use((request, response) => {
    response.status(404).json({ error: 'Not found', requestId: request.id });
  });
  app.use(errorHandler);

  return app;
}
