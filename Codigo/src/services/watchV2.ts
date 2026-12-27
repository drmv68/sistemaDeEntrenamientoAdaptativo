import { userRepo } from './userRepo';
import { unusualSet } from '@/engines/loadChecks';
import 'server-only';
import { todayBogota } from '@/lib/calendar';
import { restStep } from '@/engines/pacing';
import { completion, missingSets } from '@/lib/sessionCompletion';
import { unitFor } from '@/engines/units';
import { AppError } from '@/lib/http';
import { watchSyncSchema } from '@/lib/setSchema';
import { getSupabase } from '@/lib/supabase';
import { digest, type Device } from '@/lib/watchAuth';
import type { SessionDTO, SetLog } from '@/types/contracts';
import { sessionService } from './sessionService';

export function turnId(user: string, date: string, run: string, day: string) {
  return date + '.' + digest(JSON.stringify([user, date, run, day])).slice(0, 32);
}
function load(user: string, id?: string) {
  const date = id?.slice(0, 10) ?? todayBogota();
  return sessionService.getToday(user, {
    date,
    watch: true,
    matchTurn: id ? (run, day) => turnId(user, date, run, day) === id : undefined,
  });
}
const pendingSets = (s: SessionDTO) =>
  s.items.reduce((n, i) => n + missingSets(i), 0);
const remaining = (s: SessionDTO) =>
  s.items.find((i) => i.split !== 'previous' && i.done.length < i.prediction.sets);
const changed = () => new AppError('changed', 'Actualiza la tarjeta del reloj.', 409);
function card(user: string, s: SessionDTO) {
  const finished = Boolean(s.closed || !s.editable || !s.items.length || !s.run_id);
  const item = finished ? undefined : remaining(s);
  const p = item?.prediction;
  const sessionId = s.run_id ? turnId(user, s.date, s.run_id, s.day_key) : '';
  const exerciseId = item?.ex_id ?? '';
  const revision = digest(
    JSON.stringify([sessionId, s.sync_rev, s.watch_state, exerciseId, p?.kg, p?.reps, p?.sets, finished]),
  ).slice(0, 24);
  const totals = s.closed ? completion(s) : undefined;
  const result = {
    ...(totals ? {message: totals.missing
      ? 'Cierre parcial · ' + totals.done + '/' + totals.total + ' series'
      : totals.title} : {}),
    isLastSet: !finished && pendingSets(s) === 1,
    needsStart: !finished && !s.watch_started && !s.items.some((i) => i.done.length),
    sessionId,
    exerciseId,
    exerciseName: item
      ? Array.from(item.name).slice(0, 38).join('')
      : finished
        ? (totals?.missing ? 'Sesión finalizada' : 'Sin pendientes')
        : 'Finalizar',
    setIndex: item ? item.done.length + 1 : 0,
    setLabel: item ? item.done.length + 1 + '/' + p!.sets : '',
    weight: p?.kg ?? 0,
    reps: p?.reps ?? 0,
    unit: item?.home?.unit ?? unitFor(exerciseId),
    restSeconds: item ? restStep(item, s.checkin ?? s.morning_checkin).seconds : 0,
    revision,
    finished,
  };
  if (exerciseId.length > 160 || Buffer.byteLength(JSON.stringify(result)) > 975)
    throw new AppError('card_size', 'Acorta el identificador del ejercicio.');
  return result;
}
export async function nextCard(user: string) {
  // Al reabrir el Atajo después de medianoche no se conserva el id local.
  const prior = todayBogota(new Date(Date.now() - 6 * 3600000));
  if (prior !== todayBogota()) {
    const logs = await userRepo.getLogs(user, {date: prior});
    const recent = logs.filter(l => l.session_date === prior && !l.closed_at &&
      !l.log_obj.pending_close && l.log_obj.watch_started).map(l => ({
        id: turnId(user,prior,l.log_obj.run_id ?? l.plan_id,l.day_key),
        at: Math.max(...[l.log_obj.watch_started_at, ...l.log_obj.sets.map(s => s.done_at)]
          .map(v => Date.parse(v ?? '')).filter(Number.isFinite)),
      })).filter(l => l.at <= Date.now() && Date.now()-l.at <= 6*3600000)
      .sort((a,b) => b.at-a.at)[0];
    if (recent) {
      const last = card(user,await load(user,recent.id));
      if (last.sessionId === recent.id && !last.finished) return last;
    }
  }
  return card(user, await load(user));
}

export async function sync(device: Device, raw: unknown) {
  const b = watchSyncSchema.parse(raw);
  const user = device.user_id,
    db = getSupabase();
  const hash = digest(JSON.stringify({ ...b, forceConfirm: undefined, ...((b.action === "confirm" || b.action === "adjust") && { completedAt: undefined }) }));
  const mark = hash.slice(0, 32);
  const [saved, s] = await Promise.all([
    db
      .from('watch_events')
      .select('payload_hash,receipt')
      .eq('user_id', user)
      .eq('event_id', b.eventId)
      .maybeSingle(),
    load(user, b.sessionId),
  ]);
  if (saved.error) throw saved.error;
  if (saved.data) {
    if (saved.data.payload_hash !== hash)
      throw new AppError('event_conflict', 'Usa un identificador nuevo.', 409);
    if (saved.data.receipt.status === 'ok') return saved.data.receipt;
  }
  const current = card(user, s);
  if (!s.run_id || current.sessionId !== b.sessionId) throw changed();
  const applied = s.watch_marks?.includes(mark);
  const last =
    b.action === 'undo'
      ? s.items.flatMap((i) => i.done).sort((a, b) => Date.parse(b.done_at) - Date.parse(a.done_at))[0]
      : undefined;
  const writing = b.action === 'confirm' || b.action === 'adjust';
  const item = remaining(s);
  // Congelar la decisión inicial: un reintento de otra serie nunca debe cerrar el turno.
  const shouldClose = writing && b.autoFinish === true &&
    (saved.data ? saved.data.receipt.autoClose === true : current.isLastSet);
  const weight = b.weight ?? current.weight,
    reps = b.reps ?? current.reps;
  if (!applied) {
    if (
      current.finished ||
      current.revision !== b.revision ||
      current.exerciseId !== b.exerciseId ||
      current.setIndex !== b.setIndex ||
      (!writing && current.needsStart !== (b.action === 'start')) ||
      (writing && !item)
    )
      throw changed();
    if (b.action === 'undo' && (!last || last.source !== 'watch' || last.device_id !== device.id))
      throw new AppError('undo', 'Solo puedes deshacer tu última serie del reloj.', 409);
    if (b.action === 'finish' && !s.items.some((i) => i.done.length))
      throw new AppError('no_sets', 'Primero confirma una serie.');
    if (b.action === 'adjust' && b.weight === undefined && b.reps === undefined)
      throw new AppError('adjust', 'Indica el peso o las repeticiones.');
    if (
      writing &&
      !b.forceConfirm &&
      unusualSet(weight, reps, current.weight, current.reps)
    )
      return {
        status: 'needs_confirmation',
        warning: '¿Confirmas ' + weight + ' kg × ' + reps + ' ' + current.unit + '?',
      };
    if (!saved.data) {
      const { error } = await db
        .from('watch_events')
        .insert({
          user_id: user,
          event_id: b.eventId,
          session_id: b.sessionId,
          action: b.action,
          payload_hash: hash,
          receipt: { pending: true, restSeconds: current.restSeconds, autoClose: shouldClose },
        });
      if (error?.code === '23505') throw changed();
      if (error) throw error;
    }
  }
  const scope = {
    date: s.date,
    day_key: s.day_key,
    run_id: s.run_id,
    watch: { state: s.watch_state ?? '', rev: s.sync_rev ?? 1, mark },
  };
  let after = s;
  if (!applied) {
    if (b.action === 'start') {
      await sessionService.startWatch(user, scope);
      s.watch_started = true;
    } else if (b.action === 'finish') {
      await sessionService.close(user, { ...scope, revision: scope.watch.rev });
      s.closed = true;
    } else if (b.action === 'undo') {
      if (!last) throw changed();
      await sessionService.undo(user, { ...scope, id: last.id, revision: last.revision ?? 0 });
      after = await load(user, b.sessionId);
    } else if (item) {
      const set: SetLog = {
        id: 'watch-' + hash,
        device_id: device.id,
        event_id: b.eventId,
        ex_id: item.ex_id,
        set_idx: b.setIndex,
        kg: weight,
        reps,
        rir: item.prediction.rir,
        effort_reported: false,
        pain: null,
        tech: null,
        done_at: watchTimestamp(b.completedAt, s.items.flatMap(i => i.done)),
        source: 'watch',
        confirmed: true,
        confidence_level: 'watch_confirmed',
      };
      // saveSet ya persiste watch_started y la marca en la misma escritura que la serie.
      await sessionService.saveSet(user, { ...scope, set }, [], item);
      s.watch_started = true;
      item.done.push(set);
    }
    if (after === s) s.sync_rev = scope.watch.rev + 1;
  }
  // Si se cortó la conexión tras guardar la última serie, retomar solo el cierre.
  const closeMark = 'close-' + mark;
  let autoFinished = shouldClose && Boolean(after.watch_marks?.includes(closeMark));
  if (shouldClose && !after.closed && !remaining(after)) {
    const lastSaved = after.items.some(i => i.done.some(set => set.id === 'watch-' + hash));
    if (!lastSaved || (applied && after.watch_marks?.at(-1) !== mark)) throw changed();
    const rev = after.sync_rev!;
    await sessionService.close(user, {
      ...scope, revision: rev, watch: { ...scope.watch, rev, mark: closeMark },
    });
    after.sync_rev = rev + 1;
    after.closed = true;
    autoFinished = true;
  }
  const next = card(user, after);
  const {done, total, missing} = completion(after);
  const receipt = {
    status: 'ok',
    ...next,
    autoFinished,
    ...(b.action === 'finish' || (writing && !next.setIndex) ? {
      summaryText: done + '/' + total + ' series · ' +
        (missing ? 'Cierre parcial' : next.finished ? 'Sesión guardada' : 'Listo para cerrar'),
    } : {}),
    restSeconds: writing && next.setIndex ? (saved.data?.receipt.restSeconds ?? current.restSeconds) : 0,
  };
  const { error } = await db
    .from('watch_events')
    .update({ receipt })
    .eq('user_id', user)
    .eq('event_id', b.eventId)
    .eq('payload_hash', hash);
  if (error) throw error;
  return receipt;
}

// La marca de red no identifica el evento. Evitar invertir el orden de deshacer.
function watchTimestamp(value: string | undefined, sets: SetLog[]) {
  const now = Date.now();
  const requested = Date.parse(value ?? '');
  const at = Math.abs(now - requested) <= 300000 ? Math.min(now, requested) : now;
  const prior = Math.max(0, ...sets.map(s => Date.parse(s.done_at)).filter(Number.isFinite));
  return new Date(Math.max(at, Math.min(now, prior) + 1)).toISOString();
}
