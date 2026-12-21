import type { UserState, PlanOverrideEntry } from '@/types/contracts';
import { addDays, weeksBetween } from './math';

type Calendar = Pick<UserState, 'plan_start_date' | 'recentTraining' | 'plan_pauses'>;
export function daysApart(a: string, b: string) {
  const days = Math.round(weeksBetween(a, b) * 7);
  return Number.isFinite(days) ? Math.max(0, days) : 0;
}

// Solo se materializa una pausa al confirmar el primer cierre del regreso.
// Se conservan las fechas anteriores para reconstruir la semana histórica.
export function cycleAt(state: Calendar, date: string) {
  const start = state.plan_start_date ?? date;
  const pauses = state.plan_pauses ?? [];
  const last = state.recentTraining?.at(-1)?.date;
  const gap = last && last >= start ? daysApart(last, date) : 0;
  const offset = pauses.reduce((n, p) => n + (p.date <= date ? p.days : 0), 0);
  const skipped = gap > 7 ? gap - 1 : 0;
  const week = 1 + Math.floor(Math.max(0, daysApart(start, date) - offset - skipped) / 7);
  const active = pauses.find((p) => p.date <= date && addDays(p.date, 7) > date);
  return {
    week,
    returning: skipped > 0 || !!active,
    restart: gap > 16 || (active?.days ?? 0) >= 16,
    pauses: skipped ? [...pauses, { date, days: skipped }] : pauses,
  };
}

export function currentOverride(override: PlanOverrideEntry | undefined, date: string) {
  if (!override || override.source !== 'auto') return override;
  return override.updated_at && override.updated_at <= date && date < addDays(override.updated_at, 14)
    ? override
    : undefined;
}
