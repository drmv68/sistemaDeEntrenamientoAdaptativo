import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { progressService } from '@/services/progressService';
import { sessionService } from '@/services/sessionService';

export const runtime = 'nodejs';

const WeightSchema = z.object({
  body_kg: z.number().min(25).max(300),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const data = await progressService.get(userId);
  return ok(data, 200, { 'Cache-Control': 'private, max-age=60' });
});

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const body = await req.json().catch(() => null);
  const parsed = WeightSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('bad_request', 'Peso corporal inválido.', 400);
  }
  await sessionService.logWeight(userId, parsed.data.body_kg, parsed.data.date);
  return ok(await progressService.get(userId));
});
