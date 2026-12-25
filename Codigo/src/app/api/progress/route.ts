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
  const audit = new URL(req.url).searchParams.get('audit_exercise');
  if (audit) {
    const exId = z.string().min(1).max(120).parse(audit);
    const { rebuildExerciseMemory } = await import('@/engines/evidence');
    const { AdaptiveEngine } = await import('@/engines/AdaptiveEngine');
    const { todayBogota } = await import('@/lib/calendar');
    const [user, logs] = await Promise.all([
      userRepo.getPublic(userId),
      (async () => {
        const relevant = [];
        for (let offset = 0; ; offset += 250) {
          const page = await userRepo.getLogs(userId, { offset, exerciseId: exId });
          for (const log of page) if (log.log_obj.sets.some((set) => set.ex_id === exId)) relevant.push(log);
          if (page.length < 250) return relevant;
        }
      })(),
    ]);
    if (!user) throw new AppError('not_found', 'No se encontró la cuenta.', 404);
    const engine = new AdaptiveEngine({
      today: todayBogota(),
      level: user.level,
      goal: user.state_obj.active_goal,
    });
    try {
      return ok(
        {
          preview: true,
          truncated: false,
          ...rebuildExerciseMemory(exId, user.state_obj.e1rm_map[exId], logs, engine),
        },
        200,
        { 'Cache-Control': 'private, no-store' },
      );
    } finally {
      engine.dispose();
    }
  }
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
      'Fecha,Programa,Turno,Ejercicio,Serie,kg,Cantidad,Unidad,RIR,Origen RIR,Modo,Origen de la carga,Registro',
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
              s.homeUnit ? '' : s.kg,
              s.reps,
              s.homeUnit ?? unitFor(s.ex_id),
              s.effort_reported ? s.rir : (s.inferred_rir ?? s.rir),
              s.effort_reported ? 'declarado' : s.inferred_rir !== undefined ? 'inferido' : 'objetivo',
              l.log_obj.merged ? 'unida' : l.log_obj.retroactive ? 'sin_celular' : 'en_vivo',
              l.log_obj.retroactive && !l.log_obj.confirmed?.includes(s.ex_id)
                ? 'sin confirmar'
                : 'registrada',
              s.source ?? (l.log_obj.retroactive ? 'sin_celular' : 'web'),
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
