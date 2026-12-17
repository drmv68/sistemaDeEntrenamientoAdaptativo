import { watchRoute, watchBody, digest } from '@/lib/watchAuth';
import { watchCommandSchema, watchSyncSchema } from '@/lib/setSchema';
import { AppError } from '@/lib/http';
import { getSupabase } from '@/lib/supabase';
import { sessionService } from '@/services/sessionService';
import { sync, turnId } from '@/services/watchV2';
import type { SessionDTO } from '@/types/contracts';

async function readTurn(user: string, id: string) {
  const date = id.slice(0, 10);
  const session = await sessionService.getToday(user, {
    watch: true,
    date,
    matchTurn: (run, key) => turnId(user, date, run, key) === id,
  });
  if (!session.run_id || turnId(user, date, session.run_id, session.day_key) !== id)
    throw new AppError('changed', 'Actualiza la tarjeta del reloj.', 409);
  return session;
}
function summary(session: SessionDTO, closed: boolean) {
  const done = session.items.reduce((sum, i) => sum + i.done.length, 0);
  const total = session.items.reduce((sum, i) => sum + i.prediction.sets, 0);
  return done + '/' + total + ' series · ' + (closed ? 'Sesión guardada' : 'Listo para cerrar');
}

export const POST = watchRoute(async (device, req) => {
  const command = watchCommandSchema.parse(await watchBody(req, 4096));
  const user = device.user_id;
  // La ruta habitual de una serie conserva una sola lectura del turno.
  if (command.action === 'confirm' || command.action === 'adjust') {
    const result = await sync(device, command);
    if (result.status !== 'ok' || result.setIndex !== 0) return result;
    return { ...result, summaryText: summary(await readTurn(user, command.sessionId), false) };
  }
  const control = command;
  // La hora implícita la registra PostgreSQL al insertar el evento. No debe cambiar el hash de un reintento.
  const at = ('completedAt' in control && control.completedAt) || new Date().toISOString();
  if (Date.parse(at) > Date.now() + 60000) throw new AppError('time', 'Revisa la hora del reloj.');
  const missing = control.exerciseId === undefined || control.setIndex === undefined;
  const session =
    missing || control.action === 'finish' ? await readTurn(user, control.sessionId) : undefined;
  const item = session?.items.find((i) => i.split !== 'previous' && i.done.length < i.prediction.sets);
  const payload = {
    ...control,
    exerciseId: control.exerciseId ?? item?.ex_id ?? '',
    setIndex: control.setIndex ?? (item ? item.done.length + 1 : 0),
  };
  // Tras deshacer, la tarjeta ya cambió. Recuperar el recibo original sin ejecutar otra acción.
  const result = await sync(device, payload).catch(async (error: unknown) => {
    if (!missing || !session || !(error instanceof AppError) || error.code !== 'event_conflict') throw error;
    const saved = await getSupabase()
      .from('watch_events')
      .select('receipt,payload_hash')
      .eq('user_id', user)
      .eq('event_id', control.eventId)
      .maybeSingle();
    if (saved.error) throw saved.error;
    const stored = saved.data;
    if (stored?.receipt.status !== 'ok') throw error;
    // Solo los campos omitidos pueden haber cambiado al avanzar la tarjeta. Exigir el mismo hash guardado.
    const slots = session.items.flatMap((i) =>
      Array.from({ length: Math.min(i.prediction.sets, 20) }, (_, n) => ({
        exerciseId: i.ex_id,
        setIndex: n + 1,
      })),
    );
    slots.push({ exerciseId: '', setIndex: 0 });
    if (
      !slots.some((slot) => {
        const original = watchSyncSchema.parse({ ...slot, ...control });
        return digest(JSON.stringify({ ...original, forceConfirm: undefined })) === stored.payload_hash;
      })
    )
      throw error;
    return stored.receipt;
  });
  if (control.action !== 'finish' || !session) return result;
  return { ...result, summaryText: summary(session, true) };
});
