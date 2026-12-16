import { dailyState } from '@/engines/daily';
import { restStep } from '@/engines/pacing';
import { PlainLanguageAdapter } from '@/engines/PlainLanguageAdapter';
import { warmup } from '@/engines/recovery';
import { unitFor } from '@/engines/units';
import type {
  SessionDTO,
  SessionItemDTO,
  SetLog,
  WatchEvent,
  WatchExerciseCard,
  WatchSessionSnapshot,
} from '@/types/contracts';

function toWatchCard(item: SessionItemDTO, session: SessionDTO): WatchExerciseCard {
  const { prediction: p, plan, basis } = item;
  const tempoHint = PlainLanguageAdapter.tempo(plan.tempo);
  const techHint = PlainLanguageAdapter.technique(plan.technique);
  const unit = unitFor(item.ex_id);
  const prevKg = basis?.lastKg ?? item.done.at(-1)?.kg;
  const prevLabel =
    prevKg && unit !== 'min'
      ? `Ref. previa: ${prevKg} kg · meta ${plan.rep_min}–${plan.rep_max} ${unit}`
      : `Meta: ${plan.rep_min}–${plan.rep_max} ${unit}`;

  return {
    ex_id: item.ex_id,
    original_ex_id: item.original_ex_id,
    name: item.name,
    muscle: item.chip,
    is_compound: Boolean(item.is_compound),
    step_kg: item.step_kg,
    target_sets: p.sets,
    target_reps: p.reps,
    target_kg: p.kg,
    target_rir: p.rir,
    rep_min: plan.rep_min,
    rep_max: plan.rep_max,
    rest_s: restStep(item, session.checkin).seconds,
    action: p.action,
    reason_simple: p.reason_simple,
    ...(tempoHint ? { tempo_hint: tempoHint } : {}),
    ...(techHint ? { technique_hint: techHint } : {}),
    prev_label: prevLabel,
    ...(item.inferred_rir !== undefined ? { inferred_rir: item.inferred_rir } : {}),
    ramps: item.is_compound && unit === 'reps' ? warmup(p.kg, item.step_kg) : [],
    substitutes: item.substitutes,
    done: item.done,
  };
}

/**
 * Construye el snapshot compacto (< 8 KB) que consume el reloj o el modo muñeca en vivo.
 */
export function toWatchSnapshot(session: SessionDTO, rev = 1): WatchSessionSnapshot {
  return {
    rev,
    updated_at: new Date().toISOString(),
    date: session.date,
    day_key: session.day_key,
    day_label: session.day_label,
    run_id: session.run_id ?? '',
    week: session.week,
    weeks_total: session.weeks_total,
    ...(session.goal ? { goal: session.goal } : {}),
    status: session.status,
    is_deload: session.is_deload,
    editable: session.editable,
    closed: Boolean(session.closed),
    daily_mode: dailyState(session.checkin),
    warmup: session.warmup ?? {},
    exercises: session.items.map((it) => toWatchCard(it, session)),
  };
}

/**
 * Fusión NO destructiva para el reloj cuando la app web cambia pesos, sustitutos o calentamiento:
 * - Si la revisión entrante es más antigua para el mismo día/turno, se conserva el estado local.
 * - Conserva TODAS las series ya registradas en local aunque aún no hayan subido al servidor.
 * - Actualiza metas pendientes, descansos y calentamiento sin borrar el progreso en curso.
 */
export function mergeWatchPatch(
  local: WatchSessionSnapshot | null,
  incoming: WatchSessionSnapshot,
): WatchSessionSnapshot {
  if (!local || local.date !== incoming.date || local.day_key !== incoming.day_key || local.run_id !== incoming.run_id) {
    return incoming;
  }
  if (incoming.rev < local.rev) return local;

  const localDoneByEx = new Map<string, SetLog[]>();
  for (const card of local.exercises) {
    if (card.done.length) localDoneByEx.set(card.ex_id, card.done);
  }

  const exercises = incoming.exercises.map((card) => {
    const mergedById = new Map<string, SetLog>();
    for (const s of localDoneByEx.get(card.ex_id) ?? []) mergedById.set(s.id, s);
    for (const s of card.done) mergedById.set(s.id, s);
    const done = [...mergedById.values()].sort((a, b) => a.set_idx - b.set_idx);
    return { ...card, done };
  });

  return {
    ...incoming,
    warmup: incoming.warmup.state ? incoming.warmup : local.warmup,
    exercises,
  };
}

/**
 * Deduplica y ordena eventos pendientes emitidos por el reloj antes de enviarlos en lote.
 */
export function reconcileWatchEvents(events: readonly WatchEvent[]): WatchEvent[] {
  const undoneIds = new Set<string>();
  const setById = new Map<string, Extract<WatchEvent, { type: 'set' }>>();
  let warmupEvent: Extract<WatchEvent, { type: 'warmup' }> | null = null;
  let closeEvent: Extract<WatchEvent, { type: 'close' }> | null = null;
  const swaps = new Map<string, Extract<WatchEvent, { type: 'swap' }>>();
  const undos: Extract<WatchEvent, { type: 'undo' }>[] = [];

  for (const ev of events) {
    if (ev.type === 'set') {
      undoneIds.delete(ev.set.id);
      const prev = setById.get(ev.set.id);
      setById.set(ev.set.id, prev ? { ...ev, set: { ...ev.set, done_at: prev.set.done_at } } : ev);
    } else if (ev.type === 'undo') {
      setById.delete(ev.id);
      undoneIds.add(ev.id);
      undos.push(ev);
    } else if (ev.type === 'warmup') {
      warmupEvent = ev;
    } else if (ev.type === 'swap') {
      swaps.set(ev.from_ex_id, ev);
    } else if (ev.type === 'close') {
      closeEvent = ev;
    }
  }

  const out: WatchEvent[] = [];
  if (warmupEvent) out.push(warmupEvent);
  out.push(...swaps.values());
  out.push(...undos.filter((u) => undoneIds.has(u.id)));
  out.push(...setById.values());
  if (closeEvent) out.push(closeEvent);
  return out;
}
