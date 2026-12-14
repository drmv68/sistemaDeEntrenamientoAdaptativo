import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { userRepo } from '@/services/userRepo';
import { unitFor } from '@/engines/units';
import { progressService } from '@/services/progressService';
import { sessionService } from '@/services/sessionService';

export const runtime = 'nodejs';

const WeightSchema = z.object({
  body_kg: z.number().min(25).max(300),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  if (new URL(req.url).searchParams.has('export')) {
    const escape = (v: unknown) =>
      '"' +
      String(v)
        .replace(/^([=+@\s-])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    const lines = ['Fecha,Programa,Turno,Ejercicio,Serie,kg,Cantidad,Unidad,RIR'];
    for (let offset = 0; ; offset += 250) {
      const logs = await userRepo.getLogs(userId, { offset });
      for (const l of logs)
        for (const s of l.log_obj.sets) {
          lines.push(
            [
              l.session_date,
              l.plan_id,
              l.day_key,
              s.ex_id,
              s.set_idx,
              s.kg,
              s.reps,
              unitFor(s.ex_id),
              s.effort_reported ? s.rir : '',
            ]
              .map(escape)
              .join(','),
          );
        }
      if (logs.length < 250) break;
    }
    return new Response('\uFEFF' + lines.join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'attachment; filename=entrenamiento.csv',
      },
    });
  }
  const data = await progressService.get(userId);
  return ok(data, 200, { 'Cache-Control': 'private, no-store' });
});

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const body = await req.json().catch(() => null);
  const parsed = WeightSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('bad_request', 'Peso corporal inválido.', 400);
  }
  await sessionService.logWeight(userId, parsed.data.body_kg, parsed.data.date);
  return ok({ saved: true });
});
