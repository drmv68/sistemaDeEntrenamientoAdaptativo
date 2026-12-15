import { TIMEZONE } from '@/config/constants';
import { addDays, toDateOnly, weeksBetween } from '@/engines/math';
import type { Plan, TurnMove } from '@/types/contracts';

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

export interface ResolvedTurn {
  key: string;
  source_keys: string[];
  merged: boolean;
  slot?: 'am' | 'pm';
}

function baseDateKeys(
  plan: Plan,
  dateIso: string,
  dayMoves: Record<string, string> = {},
): string[] {
  if (dayMoves[dateIso]) return [];
  const movedFrom = Object.entries(dayMoves).find(([, to]) => to === dateIso)?.[0];
  const refDate = movedFrom ?? dateIso;
  const wd = String(isoWeekday(refDate));
  return [...(plan.plan_obj.schedule[wd] ?? [])];
}

/**
 * Resuelve los 7 días de una semana aplicando primero day_moves (legado)
 * y luego turn_moves (mover turno individual, intercambiar días o AM/PM,
 * armar doble jornada, o unir en una sola sesión).
 */
export function resolveWeekTurns(
  plan: Plan,
  weekMonday: string,
  dayMoves: Record<string, string> = {},
  turnMoves: readonly TurnMove[] = [],
): Map<string, ResolvedTurn[]> {
  const map = new Map<string, ResolvedTurn[]>();
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekMonday, i);
    const keys = baseDateKeys(plan, d, dayMoves);
    map.set(
      d,
      keys.map((key) => ({
        key,
        source_keys: [key],
        merged: false,
        slot: key.endsWith('_am') ? 'am' : key.endsWith('_pm') ? 'pm' : undefined,
      })),
    );
  }

  const weekMoves = turnMoves.filter((m) => m.week_monday === weekMonday);
  for (const mv of weekMoves) {
    const srcList = map.get(mv.from_date);
    const dstList = map.get(mv.to_date);
    if (!srcList || !dstList) continue;
    const srcIdx = srcList.findIndex((t) => t.key === mv.from_key);
    if (srcIdx < 0) continue;

    if (mv.mode === 'move') {
      const [moved] = srcList.splice(srcIdx, 1);
      if (moved) dstList.push(moved);
    } else if (mv.mode === 'swap') {
      const dstIdx = mv.to_key
        ? dstList.findIndex((t) => t.key === mv.to_key)
        : dstList.length > 0
          ? 0
          : -1;
      if (mv.from_date === mv.to_date) {
        // Intercambiar turnos AM <-> PM dentro del mismo día
        if (dstIdx >= 0 && dstIdx !== srcIdx) {
          const a = srcList[srcIdx]!;
          const b = srcList[dstIdx]!;
          const slotA = a.slot;
          const slotB = b.slot;
          srcList[srcIdx] = { ...b, slot: slotA };
          srcList[dstIdx] = { ...a, slot: slotB };
        }
      } else if (dstIdx >= 0) {
        const a = srcList[srcIdx]!;
        const b = dstList[dstIdx]!;
        srcList[srcIdx] = b;
        dstList[dstIdx] = a;
      } else {
        const [moved] = srcList.splice(srcIdx, 1);
        if (moved) dstList.push(moved);
      }
    } else if (mv.mode === 'double') {
      const [moved] = srcList.splice(srcIdx, 1);
      if (!moved) continue;
      if (mv.slot === 'am') {
        dstList.unshift({ ...moved, slot: 'am' });
        if (dstList[1] && !dstList[1].slot) dstList[1] = { ...dstList[1], slot: 'pm' };
      } else {
        if (dstList[0] && !dstList[0].slot) dstList[0] = { ...dstList[0], slot: 'am' };
        dstList.push({ ...moved, slot: 'pm' });
      }
    } else if (mv.mode === 'merge') {
      const [moved] = srcList.splice(srcIdx, 1);
      if (!moved) continue;
      const targetIdx = mv.to_key ? dstList.findIndex((t) => t.key === mv.to_key) : 0;
      if (targetIdx >= 0 && dstList[targetIdx]) {
        const target = dstList[targetIdx]!;
        const combinedSources = [...new Set([...target.source_keys, ...moved.source_keys])];
        dstList[targetIdx] = {
          key: target.key,
          source_keys: combinedSources,
          merged: true,
          slot: target.slot,
        };
      } else {
        dstList.push(moved);
      }
    }
  }

  return map;
}

export function resolvedTurnsFor(
  plan: Plan,
  dateIso: string,
  dayMoves: Record<string, string> = {},
  turnMoves: readonly TurnMove[] = [],
): ResolvedTurn[] {
  const monday = mondayOfWeek(dateIso);
  return resolveWeekTurns(plan, monday, dayMoves, turnMoves).get(dateIso) ?? [];
}

export function dayKeysFor(
  plan: Plan,
  dateIso: string,
  dayMoves: Record<string, string> = {},
  turnMoves: readonly TurnMove[] = [],
): string[] {
  if (!turnMoves.length) {
    return baseDateKeys(plan, dateIso, dayMoves);
  }
  return resolvedTurnsFor(plan, dateIso, dayMoves, turnMoves).map((t) => t.key);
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

export function dayLabelFor(dateIso: string, dayKey: string, slot?: 'am' | 'pm', merged?: boolean): string {
  const name = WEEKDAY_NAMES[isoWeekday(dateIso)] ?? 'Hoy';
  const suffix = merged ? ' · Sesión unida' : '';
  if (slot === 'am' || (!slot && dayKey.endsWith('_am'))) return `${name} · Mañana${suffix}`;
  if (slot === 'pm' || (!slot && dayKey.endsWith('_pm'))) return `${name} · Tarde${suffix}`;
  return `${name}${suffix}`;
}
