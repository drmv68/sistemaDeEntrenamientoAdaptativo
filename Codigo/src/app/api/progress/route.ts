import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { userRepo } from '@/services/userRepo';
import { unitFor } from '@/engines/units';
import { progressService } from '@/services/progressService';

export const runtime = 'nodejs';

const WeightSchema = z
  .object({
    body_kg: z.number().min(25).max(300).optional(),
    height_cm: z.number().min(120).max(230).nullable().optional(),
    date: z.iso.date().optional(),
  })
  .strict()
  .refine((data) => data.body_kg !== undefined || data.height_cm !== undefined);

export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  if (new URL(req.url).searchParams.has('profile')) {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('not_found', 'No se encontró la cuenta.', 404);
    const { weight_kg, height_cm, level } = user;
    return ok({ weight_kg, height_cm, level }, 200, { 'Cache-Control': 'private, no-store' });
  }
  if (new URL(req.url).searchParams.has('export')) {
    const escape = (v: unknown) =>
      '"' +
      String(v)
        .replace(/^([=+@\s-])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    const lines = [
      'Fecha,Programa,Turno,Ejercicio,Serie,kg,Cantidad,Unidad,RIR,Origen RIR,Modo,Origen de la carga',
    ];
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
              s.effort_reported ? s.rir : (s.inferred_rir ?? s.rir),
              s.effort_reported ? 'declarado' : s.inferred_rir !== undefined ? 'inferido' : 'objetivo',
              l.log_obj.merged ? 'unida' : l.log_obj.retroactive ? 'sin_celular' : 'en_vivo',
              l.log_obj.retroactive && !l.log_obj.confirmed?.includes(s.ex_id)
                ? 'sin confirmar'
                : 'registrada',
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
    throw new AppError('bad_request', 'Revisa el peso (25–300 kg) y la altura (120–230 cm).', 400);
  }
  const { body_kg, height_cm, date } = parsed.data;
  const profile = await userRepo.updateProfile(userId, { weight_kg: body_kg, height_cm, date });
  return ok({ saved: true, profile });
});
