import { orderedMeasurements } from './pacing';
import type { SessionLog } from '@/types/contracts';
import { best } from './summary';
import { mean, roundTo } from './math';
import { wasDeload } from './recovery';

function performance(log: SessionLog) {
  // Almacenamos por número de serie. Reconstruir el orden real sin mutar los registros.
  return best(orderedMeasurements(log.log_obj.sets));
}
function changes(previous: Map<string, number>, current: Map<string, number>) {
  if (current.size < 4 || previous.size < 4) return null;
  const ends = (values: Map<string, number>) => {
    const keys = [...values.keys()];
    return [...keys.slice(0, 2), ...keys.slice(-2)];
  };
  const keys = ends(current),
    prior = ends(previous);
  if (!keys.every((k, i) => k === prior[i])) return null;
  const delta = keys.map((k) => 100 * (current.get(k)! / previous.get(k)! - 1));
  const early = mean(delta.slice(0, 2)),
    late = mean(delta.slice(-2));
  return { early, late, drop: late < -5 - 1e-8 && late < early - 1e-8 };
}

// Dos descensos consecutivos requieren tres entrenamientos comparables por turno.
export function fatigueSignals(logs: SessionLog[], weeks: number[]) {
  const groups = new Map<string, SessionLog[]>();
  for (const log of logs) {
    if (
      !log.closed_at ||
      log.log_obj.pending_close ||
      log.log_obj.merged ||
      log.log_obj.retroactive ||
      wasDeload(log, weeks)
    )
      continue;
    const key = JSON.stringify([log.plan_id, log.log_obj.run_id, log.day_key]);
    const group = groups.get(key) ?? [];
    group.push(log);
    groups.set(key, group);
  }
  return Array.from(groups.values())
    .flatMap((group) => {
      const three = group.sort((a, b) => a.session_date.localeCompare(b.session_date)).slice(-3);
      if (three.length !== 3) return [];
      const [a, b, c] = three.map(performance);
      const first = changes(a!, b!),
        last = changes(b!, c!);
      if (!first?.drop || !last?.drop) return [];
      const recent = three[2]!;
      return [
        {
          date: recent.session_date,
          day: recent.day_key,
          early: roundTo(last.early, 0.1),
          late: roundTo(last.late, 0.1),
          previous: roundTo(first.late, 0.1),
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
