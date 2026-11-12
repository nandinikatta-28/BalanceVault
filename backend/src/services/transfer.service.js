import { createHash } from 'node:crypto';
import { httpError } from '../lib/http-error.js';
export async function executeTransfer(
  prisma,
  actor,
  { senderAccountId, receiverAccountId, amount, currency, idempotencyKey }
) {
  const [wholeAmount, fractionalAmount = ''] = amount.split('.');
  const normalizedAmount = `${wholeAmount}.${fractionalAmount.padEnd(2, '0')}`;
  const requestHash = createHash('sha256')
    .update(JSON.stringify({
      senderAccountId,
      receiverAccountId,
      amount: normalizedAmount,
      currency
    }))
    .digest('hex');
  let rows;
  try {
    rows = await prisma.$queryRaw`
      SELECT public.execute_account_transfer(
        ${actor.id}::uuid,
        ${senderAccountId}::uuid,
        ${receiverAccountId}::uuid,
        ${normalizedAmount}::numeric,
        ${currency}::char(3),
        ${idempotencyKey}::varchar(128),
        ${requestHash}::char(64)
      ) AS "transferId"
    `;
  } catch (error) {
    const message = error?.message ?? '';
    if (message.includes('Insufficient balance')) {
      throw httpError(409, 'Insufficient balance');
    }
    if (message.includes('not found')) {
      throw httpError(404, 'Account not found');
    }
    if (message.includes('Idempotency key reused')) {
      throw httpError(409, 'Idempotency key was used for a different request');
    }
    if (message.includes('must be active') || message.includes('currency mismatch')) {
      throw httpError(409, 'Account status or currency does not allow this transfer');
    }
    if (message.includes('does not belong')) {
      throw httpError(403, 'Sender account does not belong to you');
    }
    throw error;
  }
  const transfer = await prisma.transfer.findUnique({
    where: { id: rows[0].transferId },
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
  if (!transfer) {
    throw httpError(500, 'Transfer could not be retrieved');
  }
  return transfer;
}
