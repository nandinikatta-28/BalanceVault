import argon2 from 'argon2';
import { SignJWT } from 'jose';
import { httpError } from '../lib/http-error.js';
import { recordAuditEvent } from './audit.service.js';

const userSelection = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  createdAt: true
};

export async function registerUser(prisma, input) {
  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });

  try {
    return await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          email: input.email,
          displayName: input.displayName,
          passwordHash
        },
        select: userSelection
      });

      await recordAuditEvent(transaction, {
        actorUserId: user.id,
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: user.id
      });

      return user;
    });
  } catch (error) {
    if (error.code === 'P2002') {
      throw httpError(409, 'Email is already registered');
    }
    throw error;
  }
}

export async function authenticateUser(prisma, input) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...userSelection, isActive: true, passwordHash: true }
  });

  if (!user || !user.isActive || !(await argon2.verify(user.passwordHash, input.password))) {
    throw httpError(401, 'Invalid email or password');
  }

  return user;
}

export async function createAccessToken(user, config) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(new TextEncoder().encode(config.JWT_SECRET));
}