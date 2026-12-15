import { mondayOfWeek, resolveWeekTurns } from '@/lib/calendar';
import type { Plan, SessionLog, UserState } from '@/types/contracts';
import { addDays } from './math';
import { optionalAfternoon } from './recovery';

export function coveredTurns(log: SessionLog) {
  const keys = log.log_obj.merged ? log.log_obj.source_day_keys : undefined;
  return keys?.length ? [...new Set(keys)] : [log.day_key];
}

// Cada turno obligatorio tiene su propia fecha y clave original, aunque se haya unido o movido.
export function attendance(plan: Plan | null, state: UserState, logs: SessionLog[], today: string) {
  const done = new Set<string>();
  for (const l of logs) {
    if (!l.closed_at || l.log_obj.pending_close || !l.log_obj.sets.length || l.session_date > today) continue;
    for (const key of coveredTurns(l)) done.add(l.session_date + ':' + key);
  }
  const start = state.plan_start_date;
  if (!plan || !start) return { completed: done.size, total: done.size, scheduled: 0, covered: 0 };
  const optional = new Set(
    plan.plan_obj.optional_turns ??
      Object.values(plan.plan_obj.schedule).flatMap((keys) => optionalAfternoon(plan, keys) ?? []),
  );
  let scheduled = 0,
    covered = 0,
    total = 0;
  for (let w = 1; w <= plan.weeks_total; w++) {
    const monday = addDays(mondayOfWeek(start), (w - 1) * 7);
    const days = resolveWeekTurns(plan, monday, state.day_moves, state.turn_moves);
    const items = plan.plan_obj.weeks[String(w)];
    for (const [date, turns] of days) {
      if (date < start) continue;
      for (const key of new Set(turns.flatMap((t) => t.source_keys))) {
        if (!items?.[key]?.length) continue;
        total++;
        if (date > today || optional.has(key)) continue;
        scheduled++;
        if (done.has(date + ':' + key)) covered++;
      }
    }
  }
  return { completed: done.size, total, scheduled, covered };
}
