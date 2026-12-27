import { todayBogota } from '@/lib/calendar';
import { SetSchema } from '@/lib/setSchema';
import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { sessionService } from '@/services/sessionService';

export const runtime = 'nodejs';

const CheckInSchema = z.object({
  sleep_h: z.number().min(0).max(24),
  energy: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  pain: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
});

const PatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('switch_equipment'),
    date: z.iso.date(),
    day_key: z.string().min(1),
    run_id: z.string().min(1),
    from: z.string().min(1),
    to: z.string().min(1),
  }),
  z.object({
    action: z.literal('warmup'),
    date: z.iso.date(),
    day_key: z.string().min(1).max(100),
    run_id: z.string().min(1),
    change: z
      .object({
        state: z.enum(['done', 'skipped']).optional(),
        items: z
          .array(
            z.object({
              id: z.string().min(1).max(200),
              ex_id: z.string().max(120).optional(),
              name: z.string().min(1).max(180),
              sets: z.number().int().min(1).max(5),
              note: z.string().max(256).optional(),
            }),
          )
          .max(20)
          .optional(),
      })
      .strict()
      .refine((v) => !!v.items || !!v.state),
  }),
  z.object({
    action: z.literal('undo'),
    revision: z.number().int().nonnegative(),
    date: z.iso.date(),
    run_id: z.string(),
    day_key: z.string(),
    id: z.string(),
  }),
  z.object({
    action: z.literal('set'),
    date: z.iso.date('Revisa la fecha del entrenamiento.').optional(),
    run_id: z.string().optional(),
    day_key: z.string().min(1),
    set: SetSchema.extend({ late_entry: z.literal(true).optional() }),
  }),
  z.object({
    action: z.literal('checkin'),
    date: z.iso.date('Revisa la fecha del entrenamiento.').optional(),
    run_id: z.string().optional(),
    day_key: z.string().min(1),
    checkin: CheckInSchema,
    body_kg: z.number().min(25).max(300).optional(),
  }),
  z.object({
    action: z.literal('add_missing'),
    date: z.iso.date(),
    day_key: z.string().min(1),
    run_id: z.string().min(1),
    sync_rev: z.number().int().positive(),
    set: SetSchema,
  }),
  z.object({
    action: z.literal('close'),
    confirmedMissing: z.number().int().nonnegative().default(0),
    date: z.iso.date('Revisa la fecha del entrenamiento.').optional(),
    run_id: z.string().optional(),
    day_key: z.string().min(1),
  }),
  z.object({
    action: z.literal('retroactive'),
    date: z.iso.date('Revisa la fecha del entrenamiento.').optional(),
    day_key: z.string().min(1),
    adjustments: z
      .array(
        z.object({
          ex_id: z.string().min(1),
          kg: z.number().min(0).max(1000),
          reps: z.number().int().min(1).max(100),
        }),
      )
      .optional(),
  }),
]);

export const GET = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const url = new URL(req.url);
  const day = url.searchParams.get('day') ?? undefined;
  const date = url.searchParams.get('date') ?? undefined;
  if (date !== undefined && (!z.iso.date().safeParse(date).success || date > todayBogota()))
    throw new AppError('invalid_date', 'Revisa la fecha del entrenamiento.');
  const session = await sessionService.getToday(userId, { date, dayKey: day });
  return ok(session);
});

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  const body = await req.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('bad_request', parsed.error.issues[0]?.message ?? 'Datos de sesión inválidos.', 400);
  }

  const d = parsed.data;
  if (d.action === 'switch_equipment') return ok(await sessionService.switchEquipment(userId, d));
  if (d.action === 'warmup') return ok(await sessionService.saveWarmup(userId, d));
  if (d.action === 'undo') return ok(await sessionService.undo(userId, d));
  if (d.action === 'set')
    return ok(await sessionService.saveSet(userId, { ...d, set: { ...d.set, source: 'web' } }));
  if (d.action === 'add_missing')
    return ok(
      await sessionService.close(userId, {
        date: d.date,
        run_id: d.run_id,
        day_key: d.day_key,
        addition: { set: { ...d.set, source: 'web' }, revision: d.sync_rev },
      }),
    );
  if (d.action === 'checkin') return ok(await sessionService.saveCheckIn(userId, d));
  if (d.action === 'retroactive') return ok(await sessionService.completeRetroactive(userId, d));
  return ok(await sessionService.close(userId, d));
});
