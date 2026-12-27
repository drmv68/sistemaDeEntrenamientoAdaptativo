import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { planService } from '@/services/planService';

const mark = z
  .object({
    ex_id: z.string().min(1).max(160),
    kg: z.number().positive().max(1000),
    reps: z.number().int().min(1).max(30),
  })
  .strict();

export const GET = withErrors(async (req: Request) => {
  const id = await requireUserId(req);
  return ok(await planService.exercises(id, true));
});

export const POST = withErrors(async (req: Request) => {
  const id = await requireUserId(req);
  const parsed = mark.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    throw new AppError('calibration', 'Revisa el ejercicio, los kilos y las repeticiones.');
  const { ex_id, kg, reps } = parsed.data;
  return ok(await planService.calibrate(id, ex_id, kg, reps));
});
