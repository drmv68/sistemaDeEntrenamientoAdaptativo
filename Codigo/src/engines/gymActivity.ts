import type { Exercise, MuscleId, MuscleVolume, SessionLog } from '@/types/contracts';
import { isStrength } from './units';

type Movement = { id: string; name: string; sets: number; reps: number; kg: number };

// Solo presentación. El volumen sigue siendo el resultado de la matriz de fuerza.
export function gymActivity(
  volume: MuscleVolume[],
  logs: SessionLog[],
  exercises: ReadonlyMap<string, Exercise>,
  week: number,
  today: string,
  previous: MuscleVolume[] = [],
) {
  const rows = new Map(volume.map((row) => [row.muscle, row]));
  for (const prev of previous) {
    const row = rows.get(prev.muscle);
    if (row && prev.fractional > 0) row.previousVolume = prev.fractional;
  }
  const movements = new Map<string, Movement>();
  const latest = new Map<string, string>();
  for (const log of logs) {
    if (log.session_date > today || log.log_obj.pending_close || log.week_num > week) continue;
    const { retroactive, confirmed, sets } = log.log_obj;
    for (const s of sets) {
      if (
        s.confirmed === false ||
        s.homeUnit ||
        !isStrength(s.ex_id) ||
        (retroactive && !confirmed?.includes(s.ex_id))
      )
        continue;
      const ex = exercises.get(s.ex_id);
      if (!ex || ex.meta_obj.home) continue;
      if (log.session_date > (latest.get(ex.id) ?? '')) latest.set(ex.id, log.session_date);
      if (log.week_num !== week) continue;
      let movement = movements.get(ex.id);
      if (!movement) {
        movement = { id: ex.id, name: ex.name, sets: 0, reps: 0, kg: 0 };
        movements.set(ex.id, movement);
      }
      movement.sets++;
      if (Number.isFinite(s.reps) && s.reps > 0) movement.reps += s.reps;
      if (Number.isFinite(s.kg)) movement.kg = Math.max(movement.kg, s.kg);
    }
  }

  for (const [id, date] of latest) {
    const movement = movements.get(id);
    for (const [key, w] of Object.entries(exercises.get(id)!.meta_obj.muscles)) {
      const row = rows.get(key as MuscleId);
      if (!row || (w !== 1 && w !== 0.5)) continue;
      if (!row.lastWorked || date > row.lastWorked) row.lastWorked = date;
      if (movement) (row.sources ??= []).push(movement);
    }
  }
}
