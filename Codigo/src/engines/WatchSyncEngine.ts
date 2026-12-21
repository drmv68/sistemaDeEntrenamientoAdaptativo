import { hasLegacyDefaults } from './evidence';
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
 * Construye el estado del turno que consume el reloj o el modo muñeca en vivo.
 */
export function toWatchSnapshot(session: SessionDTO, rev = session.sync_rev ?? 1): WatchSessionSnapshot {
  const exercises = session.items.map((it) => toWatchCard(it, session));
  const last = exercises
    .flatMap((card) => card.done.map((set) => ({ card, set })))
    .sort((a, b) => Date.parse(b.set.done_at) - Date.parse(a.set.done_at))[0];
  const until =
    last && session.editable && !session.closed && last.card.done.length < last.card.target_sets
      ? Date.parse(last.set.done_at) + 1000 * last.card.rest_s
      : 0;
  return {
    ...(last ? { rest_set: last.set.id, rest_until: until } : {}),
    rev,
    deleted_ids: session.deleted_ids,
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
    exercises,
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
  if (
    !local ||
    local.session_id !== incoming.session_id ||
    local.date !== incoming.date ||
    local.day_key !== incoming.day_key ||
    local.run_id !== incoming.run_id
  ) {
    return incoming;
  }
  if (incoming.rev < local.rev) return local;

  const deleted = new Set(incoming.deleted_ids);
  const exercises = incoming.exercises.map((card) => {
    const slots = new Set(card.done.map((s) => s.set_idx));
    const pending =
      local.exercises
        .find((c) => c.ex_id === card.ex_id)
        ?.done.filter(
          (s) =>
            !incoming.closed &&
            s.confirmed === false &&
            !deleted.has(s.id) &&
            !slots.has(s.set_idx) &&
            !card.done.some((x) => x.id === s.id) &&
            s.set_idx <= card.target_sets,
        ) ?? [];
    return { ...card, done: [...card.done, ...pending].sort((a, b) => a.set_idx - b.set_idx) };
  });
  return { ...incoming, exercises };
}

export function sessionKey(account: string, session: { date: string; day_key: string; run_id: string }) {
  return JSON.stringify([account, session.run_id, session.date, session.day_key]);
}

// El orden de recepción nunca concede autoridad para modificar una medición anterior.
export function resolveSyncConflict(
  previous: SetLog | undefined,
  incoming: SetLog,
  deleted: readonly string[] = [],
) {
  if (deleted.includes(incoming.id)) return 'conflict';
  if (!previous) return incoming.revision ? 'conflict' : 'insert';
  if (previous.ex_id !== incoming.ex_id || previous.set_idx !== incoming.set_idx) return 'conflict';
  if (
    previous.kg === incoming.kg &&
    previous.reps === incoming.reps &&
    ((previous.tech === incoming.tech && previous.pain === incoming.pain &&
      !(hasLegacyDefaults(previous) && incoming.ratings_explicit)) ||
      (hasLegacyDefaults(previous) &&
        incoming.source === 'watch' &&
        incoming.tech === null &&
        incoming.pain === null)) &&
    previous.effort_reported === incoming.effort_reported &&
    (incoming.effort_reported === false || previous.rir === incoming.rir)
  )
    return 'replay';
  return incoming.revision === (previous.revision ?? 0) ? 'update' : 'conflict';
}

export function reconcileWatchEvents(events: readonly WatchEvent[]) {
  const seen = new Set<string>();
  return events.filter((ev) => {
    const key = JSON.stringify([ev.session_id, ev.device_id, ev.event_id, ev]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
