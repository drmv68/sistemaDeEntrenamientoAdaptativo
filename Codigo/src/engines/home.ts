import type { HomeExercise, PlanItem, Prediction } from '@/types/contracts';

export const unitNames = { reps: 'Repeticiones', s: 'Segundos', min: 'Minutos', m: 'Metros' };
export function homeTarget(item: PlanItem, home: HomeExercise): Prediction {
  const reason = home.unit === 'reps' && home.mode === 'fuerza' && item.rir > 0
    ? 'Termina sintiendo que podrías hacer ' + item.rir + ' más.'
    : 'Sigue el ritmo del plan sin forzar el movimiento.';
  return { kg: 0, reps: item.rep_min, sets: item.sets, rir: item.rir, action: 'hold', reason_simple: reason };
}
