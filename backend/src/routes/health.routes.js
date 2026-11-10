import { Router } from 'express';

export function createHealthRouter({ prisma, redis }) {
  const router = Router();

  router.get('/health/live', (request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  router.get('/health/ready', async (request, response) => {
    const checks = await Promise.allSettled([
      prisma.$queryRaw`SELECT 1`,
      redis.ping()
    ]);
    const ready = checks.every((check) => check.status === 'fulfilled');

    response.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
      dependencies: {
        database: checks[0].status === 'fulfilled' ? 'ok' : 'unavailable',
        redis: checks[1].status === 'fulfilled' ? 'ok' : 'unavailable'
      }
    });
  });

  return router;
}