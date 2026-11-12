import { Router } from 'express';
import { createAuthentication } from '../middleware/authentication.js';
export function createAccountsRouter({ prisma, config }) {
  const router = Router();
  router.use(createAuthentication(prisma, config));
  router.get('/', async (request, response) => {
    const accounts = await prisma.account.findMany({
      where: {
        ownerId: request.auth.id
      },
      orderBy: {
        createdAt: 'desc'
      },
      select: {
        id: true,
        accountNumber: true,
        balance: true,
        currency: true,
        status: true,
        createdAt: true
      }
    });
    response.json({ accounts });
  });
  return router;
}
