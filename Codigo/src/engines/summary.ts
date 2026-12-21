import { duration } from '@/lib/sessionClock';
import { E1RM_REP_CAP } from '@/config/constants';
import type { SessionLog, SetLog } from '@/types/contracts';
import { addDays, epley, mean, roundTo } from './math';
import { isStrength } from './units';

export function best(sets: SetLog[]) {
  const values = new Map<string, number>();
  for (const s of sets) {
    if (s.confirmed === false || !isStrength(s.ex_id) || s.kg <= 0 || s.reps <= 0 || s.reps > E1RM_REP_CAP)
      continue;
    // Comparación homogénea, incluso si el usuario decidió omitir su esfuerzo.
    values.set(s.ex_id, Math.max(values.get(s.ex_id) ?? 0, epley(s.kg, s.reps)));
  }
  return values;
}

export function weeklySummary(log: SessionLog, history: SessionLog[]) {
  const sets = log.log_obj.sets;
  const stamps = sets.map((s) => Date.parse(s.done_at)).filter(Number.isFinite);
  const time = log.log_obj.retroactive ? null : duration(stamps, Date.parse(log.closed_at ?? ''), Date.parse(log.log_obj.watch_started_at ?? ''));
  const reference = addDays(log.session_date, -7);
  const previous = history.find(
    (l) =>
      l.closed_at &&
      !l.log_obj.pending_close &&
      l.session_date === reference &&
      l.day_key === log.day_key &&
      l.plan_id === log.plan_id &&
      l.log_obj.run_id === log.log_obj.run_id,
  );
  const measured = (l: SessionLog) =>
    l.log_obj.retroactive
      ? l.log_obj.sets.filter((s) => l.log_obj.confirmed?.includes(s.ex_id))
      : l.log_obj.sets;
  const then = best(previous ? measured(previous) : []);
  const now = best(measured(log));
  const changes = Array.from(now).flatMap(([id, value]) => {
    const old = then.get(id);
    return old ? [(value / old - 1) * 100] : [];
  });
  return {
    minutes: time?.minutes ?? null,
    ...(time ? {duration_source: time.clamped ? 'clamped' : time.measured ? 'measured' : 'estimated'} : {}),
    sets: sets.length,
    exercises: new Set(sets.map((s) => s.ex_id)).size,
    reference,
    matched: changes.length,
    percent: changes.length ? roundTo(mean(changes), 0.1) : null,
    baseline: !previous,
  };
}
