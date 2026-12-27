import { mondayOfWeek, resolveWeekTurns } from '@/lib/calendar';
import type { Plan, SessionLog, UserState } from '@/types/contracts';
import { addDays } from './math';
import { cycleAt } from './returnPlan';
import { optionalAfternoon } from './recovery';

// Los cierres antiguos solo necesitan fecha, turno y procedencia para la constancia.
export type Visit = Pick<SessionLog,'day_key'|'session_date'|'status'> & {
  log_obj: Pick<SessionLog['log_obj'],'merged'|'source_day_keys'>;
};
export function coveredTurns(log: Visit) {
  const keys = log.log_obj.merged ? log.log_obj.source_day_keys : undefined;
  return keys?.length ? [...new Set(keys)] : [log.day_key];
}

// Cada turno obligatorio tiene su propia fecha y clave original, aunque se haya unido o movido.
export function attendance(plan: Plan | null, state: UserState, logs: SessionLog[], today: string, earlier: Visit[] = []) {
  const done = new Set<string>();
  for (const l of logs) {
    if (!l.closed_at || l.log_obj.pending_close || !l.log_obj.sets.length || l.session_date > today)
      continue;
    for (const key of coveredTurns(l)) done.add(l.session_date + ':' + key);
  }
  for (const l of earlier)
    for (const key of coveredTurns(l)) done.add(l.session_date + ':' + key);
  const start = state.plan_start_date;
  if (!plan || !start) return { completed: done.size, total: done.size, scheduled: 0, covered: 0 };
  const optional = new Set(
    plan.plan_obj.optional_turns ??
      Object.values(plan.plan_obj.schedule).flatMap((keys) => optionalAfternoon(plan, keys) ?? []),
  );
  let scheduled = 0,
    covered = 0,
    total = 0;
  // Recorrer días efectivos. Saltar las pausas sin imputar ausencias al usuario.
  const pauses = cycleAt(state, today).pauses;
  let monday = mondayOfWeek(start);
  let days = resolveWeekTurns(plan, monday, state.day_moves, state.turn_moves);
  let date = start;
  for (let i = 0; i < plan.weeks_total * 7; i++) {
    for (const pause of pauses) {
      if (date === addDays(pause.date, -pause.days)) date = pause.date;
    }
    if (monday !== mondayOfWeek(date)) {
      monday = mondayOfWeek(date);
      days = resolveWeekTurns(plan, monday, state.day_moves, state.turn_moves);
    }
    const items = plan.plan_obj.weeks[String(1 + Math.floor(i / 7))];
    const turns = days.get(date) ?? [];
    for (const key of new Set(turns.flatMap((t) => t.source_keys))) {
      if (!items?.[key]?.length) continue;
      total++;
      if (date > today || optional.has(key)) continue;
      scheduled++;
      if (done.has(date + ':' + key)) covered++;
    }
    date = addDays(date, 1);
  }
  return { completed: done.size, total, scheduled, covered };
}
