import { jwtVerify } from 'jose';
import { httpError } from '../lib/http-error.js';

export function createAuthentication(prisma, config) {
  return async function authenticateRequest(request, response, next) {
    const authorization = request.get('authorization');
    const match = authorization?.match(/^Bearer ([A-Za-z0-9._~-]+)$/);

    if (!match) {
      return next(httpError(401, 'Authentication required'));
    }

    let payload;
    try {
      ({ payload } = await jwtVerify(match[1], new TextEncoder().encode(config.JWT_SECRET), {
        algorithms: ['HS256'],
        issuer: config.JWT_ISSUER,
        audience: config.JWT_AUDIENCE
      }));
    } catch {
      return next(httpError(401, 'Authentication required'));
    }

    if (typeof payload.sub !== 'string') {
      return next(httpError(401, 'Authentication required'));
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        isActive: true,
        createdAt: true
      }
    });

    if (!user || !user.isActive) {
      return next(httpError(401, 'Authentication required'));
    }

    request.auth = user;
    return next();
  };
}

export function requireRole(...roles) {
  return function authorizeRole(request, response, next) {
    if (!request.auth || !roles.includes(request.auth.role)) {
      return next(httpError(403, 'Forbidden'));
    }
    return next();
  };
}