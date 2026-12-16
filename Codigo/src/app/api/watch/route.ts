import { z } from 'zod';
import { AppError, ok, requireUserId, withErrors } from '@/lib/http';
import { SetSchema } from '@/lib/setSchema';
import { sessionService } from '@/services/sessionService';

// La app autenticada reenvía la serie con el mismo identificador en reintentos y correcciones.
const event = z
  .object({
    action: z.literal('set'),
    date: z.iso.date(),
    run_id: z.string().min(1).max(200),
    day_key: z.string().min(1).max(100),
    set: SetSchema.extend({ effort_reported: z.boolean().default(false) }),
  })
  .strict();

export const PATCH = withErrors(async (req: Request) => {
  const userId = await requireUserId(req);
  if (!req.headers.get('x-gym-account'))
    throw new AppError('missing_account', 'Abre el turno en tu cuenta antes de sincronizar.', 400);
  const parsed = event.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    throw new AppError('bad_watch_set', 'Revisa la fecha, el turno y los datos de la serie del reloj.', 400);
  return ok(await sessionService.saveSet(userId, parsed.data));
});
