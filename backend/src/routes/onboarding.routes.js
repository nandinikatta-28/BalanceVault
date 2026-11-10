import { Router } from 'express';
import { z } from 'zod';
import { createAuthentication } from '../middleware/authentication.js';
import { getOwnOnboarding, saveOnboarding, submitOnboarding } from '../services/onboarding.service.js';

const dateOfBirthSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime())
      && date.toISOString().slice(0, 10) === value
      && date < new Date(new Date().toISOString().slice(0, 10));
  }, 'Date of birth must be a valid past date')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const onboardingSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^\+?[0-9][0-9 ()-]{6,30}$/),
  dateOfBirth: dateOfBirthSchema,
  addressLine1: z.string().trim().min(1).max(160),
  addressLine2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(1).max(100),
  region: z.string().trim().min(1).max(100),
  postalCode: z.string().trim().min(1).max(20),
  countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase())
}).strict();

export function createOnboardingRouter({ prisma, config }) {
  const router = Router();
  const authenticate = createAuthentication(prisma, config);
  router.use(authenticate);

  router.get('/me', async (request, response) => {
    const onboarding = await getOwnOnboarding(prisma, request.auth.id);
    response.json({ onboarding });
  });

  router.put('/me', async (request, response) => {
    const input = onboardingSchema.parse(request.body);
    const onboarding = await saveOnboarding(prisma, request.auth.id, input);
    response.json({ onboarding });
  });

  router.post('/me/submit', async (request, response) => {
    const onboarding = await submitOnboarding(prisma, request.auth.id);
    response.json({ onboarding });
  });

  return router;
}