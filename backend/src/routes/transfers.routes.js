import { Router } from 'express';
import { z } from 'zod';
import { createAuthentication, requireRole } from '../middleware/authentication.js';
import { executeTransfer } from '../services/transfer.service.js';
const transferSchema = z.object({
  senderAccountId: z.string().uuid(),
  receiverAccountId: z.string().uuid(),
  amount: z.string()
    .regex(/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/)
    .refine((amount) => /[1-9]/.test(amount), 'Amount must be greater than zero'),
  currency: z.string().regex(/^[A-Z]{3}$/)
}).strict();
export function createTransfersRouter({ prisma, config }) {
  const router = Router();
  router.use(
    createAuthentication(prisma, config),
    requireRole('USER')
  );
  router.get('/', async (request, response) => {
    const transfers = await prisma.transfer.findMany({
      where: {
        OR: [
          { sender: { is: { ownerId: request.auth.id } } },
          { receiver: { is: { ownerId: request.auth.id } } }
        ]
      },
      orderBy: {
        createdAt: 'desc'
      },
      take: 50,
      select: {
        id: true,
        senderAccountId: true,
        receiverAccountId: true,
        amount: true,
        currency: true,
        status: true,
        createdAt: true,
        ledgerEntries: {
          select: {
            accountId: true,
            entryType: true,
            amount: true,
            currency: true
          }
        }
      }
    });
    response.json({ transfers });
  });

  router.post('/', async (request, response) => {
    const input = transferSchema.parse(request.body);
    const idempotencyKey = request.get('Idempotency-Key');
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{1,128}$/.test(idempotencyKey)) {
      return response.status(400).json({
        error: 'A valid Idempotency-Key header is required'
      });
    }
    const transfer = await executeTransfer(
      prisma,
      request.auth,
      { ...input, idempotencyKey }
    );
    response.status(201).json({ transfer });
  });
  return router;
}
