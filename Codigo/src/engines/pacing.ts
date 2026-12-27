import type { CheckIn, SessionItemDTO, SetLog } from '@/types/contracts';
import { dailyState } from './daily';
import { isStrength } from './units';

// Una serie recordada aporta esfuerzo y volumen, pero se desconoce su hora real.
export function orderedMeasurements(sets: readonly SetLog[]) {
  return sets.filter(s => !s.late_entry).sort((a, b) => Date.parse(a.done_at) - Date.parse(b.done_at));
}

export function intervalsByExercise(sets: readonly SetLog[]) {
  const entries = new Map<string, number[]>();
  const ordered = orderedMeasurements(sets);
  ordered.forEach((s, i) => {
    const prev = ordered[i - 1];
    if (s.homeUnit || !prev || prev.homeUnit || s.ex_id !== prev.ex_id || !isStrength(s.ex_id)) return;
    const seconds = (Date.parse(s.done_at) - Date.parse(prev.done_at)) / 1000;
    if (seconds >= 30 && seconds <= 600) {
      const list = entries.get(s.ex_id) ?? [];
      list.push(seconds);
      entries.set(s.ex_id, list);
    }
  });
  return entries;
}
export function medianInterval(values: number[]) {
  if (values.length < 5) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  return Math.round(
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2,
  );
}

// El intervalo entre dos registros incluye la ejecución. Usamos la misma estimación que en Hoy.
// Limitar el ajuste evita convertir una pausa larga en la nueva referencia del reloj.
export const SET_SECONDS = 45;
export function movementSeconds(item: SessionItemDTO) {
  if (!item.home) return SET_SECONDS;
  const sides = item.home.perSide ? 2 : 1;
  const target = item.prediction.reps * sides;
  if (item.home.unit === 's') return target;
  if (item.home.unit === 'min') return target * 60;
  if (item.home.unit === 'm') return SET_SECONDS;
  const tempo = item.plan.tempo;
  const seconds = tempo && /^\d+(-\d+){2,3}$/.test(tempo)
    ? tempo.split('-').reduce((sum,n)=>sum+Number(n),0) : 0;
  return target * (seconds || 4);
}
export function restStep(
  item: Pick<SessionItemDTO, 'ex_id' | 'is_compound' | 'plan' | 'interval'>,
  check?: CheckIn,
) {
  const prescribed = item.plan.rest_s;
  const shift =
    item.interval == null || item.plan.technique !== 'normal'
      ? 0
      : Math.min(15, Math.max(-15, 5 * Math.round((item.interval - SET_SECONDS - prescribed) / 5)));
  const tired = item.is_compound && dailyState(check) === 'protect';
  const seconds = tired
    ? prescribed + Math.max(20, Math.min(30, 25 + shift))
    : Math.max(Math.min(60, prescribed), prescribed + shift);
  return { kind: 'rest' as const, exercise: item.ex_id, seconds };
}
