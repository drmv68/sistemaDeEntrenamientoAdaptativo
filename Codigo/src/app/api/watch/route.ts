import { todayBogota } from '@/lib/calendar';
import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { SetSchema } from '@/lib/setSchema';
import { sessionService } from '@/services/sessionService';

export const runtime = 'nodejs';

// La app autenticada reenvía la serie con el mismo identificador en reintentos y correcciones.
const PatchSetSchema = z
  .object({
    action: z.literal('set'),
    confirmed: z.literal(true).optional(),
    date: z.iso.date(),
    run_id: z.string().min(1).max(200),
    day_key: z.string().min(1).max(100),
    set: SetSchema.extend({ effort_reported: z.boolean().default(false) }),
  })
  .strict();

const key = z.string().min(1).max(200);
export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  if (!req.headers.get('x-gym-account'))
    throw new AppError('missing_account', 'Abre el turno en tu cuenta antes de sincronizar.', 400);
  const body = await req.json().catch(() => null);
  if (body?.action === 'recovery') {
    const bpm = z.number().int().min(30).max(240);
    const value = z
      .object({ end: bpm, s30: bpm.optional(), s60: bpm.optional(), s90: bpm.optional() })
      .refine((x) => x.s30 || x.s60 || x.s90);
    const input = z
      .object({
        date: z.iso.date(),
        day_key: key,
        run_id: key,
        id: key,
        done_at: z.iso.datetime({ offset: true }),
        value,
      })
      .parse(body);
    return ok(await sessionService.saveRecovery(userId, input));
  }
  const parsed = PatchSetSchema.safeParse(body);
  if (
    !parsed.success ||
    (!parsed.data.confirmed && !parsed.data.set.confirmed) ||
    (!parsed.data.set.revision && todayBogota(new Date(parsed.data.set.done_at)) !== parsed.data.date)
  )
    throw new AppError('bad_watch_set', 'Revisa la fecha, el turno y los datos de la serie del reloj.', 400);
  return ok(
    await sessionService.saveSet(userId, {
      ...parsed.data,
      set: {
        ...parsed.data.set,
        source: 'watch',
        tech: null,
        pain: null,
        confidence_level: 'watch_confirmed',
      },
    }),
  );
});
