import { TIMEZONE } from '@/config/constants';
import { addDays, toDateOnly, weeksBetween } from '@/engines/math';
import type { Plan } from '@/types/contracts';

export function todayBogota(now = new Date()): string {
  // en-CA formatea directamente como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 1 = lunes ... 7 = domingo */
export function isoWeekday(dateIso: string): number {
  const day = new Date(`${toDateOnly(dateIso)}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function mondayOfWeek(dateIso: string): string {
  return addDays(dateIso, -(isoWeekday(dateIso) - 1));
}

export function weekOf(startDate: string, today: string): number {
  const w = Math.floor(weeksBetween(mondayOfWeek(startDate), today)) + 1;
  return Math.max(1, w);
}

export function dayKeysFor(
  plan: Plan,
  dateIso: string,
  dayMoves: Record<string, string> = {},
): string[] {
  // Si la sesión de hoy fue movida a otra fecha, hoy queda libre
  if (dayMoves[dateIso]) return [];
  // Si otra fecha se movió a hoy, heredamos el día original
  const movedFrom = Object.entries(dayMoves).find(([, to]) => to === dateIso)?.[0];
  const refDate = movedFrom ?? dateIso;
  const wd = String(isoWeekday(refDate));
  return plan.plan_obj.schedule[wd] ?? [];
}

const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo',
};

export function dayLabelFor(dateIso: string, dayKey: string): string {
  const name = WEEKDAY_NAMES[isoWeekday(dateIso)] ?? 'Hoy';
  if (dayKey.endsWith('_am')) return `${name} · Mañana`;
  if (dayKey.endsWith('_pm')) return `${name} · Tarde`;
  return name;
}
