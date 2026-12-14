import type { SessionLog, UserState, Plan, Exercise } from '@/types/contracts';

export function belongs(log: SessionLog, state: UserState) {
  return (
    log.plan_id === state.active_plan_id &&
    log.log_obj.run_id === state.run_id &&
    (!state.plan_start_date || log.session_date >= state.plan_start_date)
  );
}
export function catalog(plan: Plan | null, base: Map<string, Exercise>) {
  const result = new Map(base);
  for (const ex of plan?.plan_obj.exercises ?? []) result.set(ex.id, ex);
  return result;
}
export function storageKey(day: string, run?: string) {
  return run ? day + '@' + run : day;
}
