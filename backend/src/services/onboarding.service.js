import { httpError } from '../lib/http-error.js';
import { recordAuditEvent } from './audit.service.js';

const onboardingSelection = {
  id: true,
  userId: true,
  firstName: true,
  lastName: true,
  phone: true,
  dateOfBirth: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  region: true,
  postalCode: true,
  countryCode: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
  reviewNote: true,
  createdAt: true,
  updatedAt: true
};

export async function getOwnOnboarding(prisma, userId) {
  const onboarding = await prisma.onboarding.findUnique({
    where: { userId },
    select: onboardingSelection
  });

  if (!onboarding) {
    throw httpError(404, 'Onboarding record not found');
  }
  return onboarding;
}

export async function saveOnboarding(prisma, userId, input) {
  try {
    return await prisma.$transaction(async (transaction) => {
      const current = await transaction.onboarding.findUnique({
        where: { userId },
        select: { id: true, status: true }
      });

      if (current && !['DRAFT', 'REJECTED'].includes(current.status)) {
        throw httpError(409, 'Onboarding cannot be edited in its current state');
      }

      let onboarding;
      if (current) {
        const update = await transaction.onboarding.updateMany({
          where: { userId, status: current.status },
          data: {
            ...input,
            status: 'DRAFT',
            submittedAt: null,
            reviewedAt: null,
            reviewerId: null,
            reviewNote: null
          }
        });
        if (update.count !== 1) {
          throw httpError(409, 'Onboarding changed while being edited');
        }
        onboarding = await transaction.onboarding.findUnique({
          where: { userId },
          select: onboardingSelection
        });
      } else {
        onboarding = await transaction.onboarding.create({
          data: { ...input, userId },
          select: onboardingSelection
        });
      }

      await recordAuditEvent(transaction, {
        actorUserId: userId,
        action: 'ONBOARDING_SAVED',
        resourceType: 'onboarding',
        resourceId: onboarding.id
      });
      return onboarding;
    });
  } catch (error) {
    if (error.code === 'P2002') {
      throw httpError(409, 'Onboarding record changed concurrently');
    }
    throw error;
  }
}

export async function submitOnboarding(prisma, userId) {
  return prisma.$transaction(async (transaction) => {
    const update = await transaction.onboarding.updateMany({
      where: { userId, status: 'DRAFT' },
      data: { status: 'SUBMITTED', submittedAt: new Date() }
    });

    if (update.count !== 1) {
      const current = await transaction.onboarding.findUnique({
        where: { userId },
        select: { id: true }
      });
      if (!current) {
        throw httpError(404, 'Onboarding record not found');
      }
      throw httpError(409, 'Only a draft can be submitted');
    }

    const onboarding = await transaction.onboarding.findUnique({
      where: { userId },
      select: onboardingSelection
    });
    await recordAuditEvent(transaction, {
      actorUserId: userId,
      action: 'ONBOARDING_SUBMITTED',
      resourceType: 'onboarding',
      resourceId: onboarding.id
    });
    return onboarding;
  });
}