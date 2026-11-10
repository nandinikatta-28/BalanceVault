import { httpError } from '../lib/http-error.js';
import { recordAuditEvent } from './audit.service.js';

export async function setUserActive(prisma, actor, userId, isActive) {
  if (actor.id === userId && !isActive) {
    throw httpError(409, 'Administrators cannot disable their own account');
  }

  return prisma.$transaction(async (transaction) => {
    const result = await transaction.user.updateMany({
      where: { id: userId },
      data: { isActive }
    });
    if (result.count !== 1) {
      throw httpError(404, 'User not found');
    }

    const user = await transaction.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, role: true, isActive: true, createdAt: true }
    });
    await recordAuditEvent(transaction, {
      actorUserId: actor.id,
      action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      resourceType: 'user',
      resourceId: userId
    });
    return user;
  });
}

export async function reviewOnboarding(prisma, actor, onboardingId, decision, reviewNote) {
  return prisma.$transaction(async (transaction) => {
    const result = await transaction.onboarding.updateMany({
      where: { id: onboardingId, status: 'SUBMITTED' },
      data: {
        status: decision,
        reviewerId: actor.id,
        reviewedAt: new Date(),
        reviewNote: reviewNote ?? null
      }
    });
    if (result.count !== 1) {
      const current = await transaction.onboarding.findUnique({
        where: { id: onboardingId },
        select: { id: true }
      });
      if (!current) {
        throw httpError(404, 'Onboarding record not found');
      }
      throw httpError(409, 'Only submitted onboarding can be reviewed');
    }

    const onboarding = await transaction.onboarding.findUnique({
      where: { id: onboardingId },
      select: { id: true, userId: true, status: true, reviewerId: true, reviewedAt: true, reviewNote: true }
    });
    await recordAuditEvent(transaction, {
      actorUserId: actor.id,
      action: `ONBOARDING_${decision}`,
      resourceType: 'onboarding',
      resourceId: onboardingId
    });
    return onboarding;
  });
}