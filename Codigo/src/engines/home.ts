import { COPY } from '@/config/copy';
import type {
  Exercise,
  HomeExercise,
  PlanItem,
  Prediction,
  SessionItemDTO,
  UserState,
} from '@/types/contracts';
import { ratings } from './evidence';
import { addDays } from './math';

export const unitNames = { reps: 'Repeticiones', s: 'Segundos', min: 'Minutos', m: 'Metros' };
export function homeTarget(item: PlanItem, home: HomeExercise): Prediction {
  const reason =
    home.unit === 'reps' && home.mode === 'fuerza' && item.rir > 0
      ? 'Termina sintiendo que podrías hacer ' + item.rir + ' más.'
      : 'Sigue el ritmo del plan sin forzar el movimiento.';
  return { kg: 0, reps: item.rep_min, sets: item.sets, rir: item.rir, action: 'hold', reason_simple: reason };
}

export interface HomeMark {
  unit: HomeExercise['unit'];
  count: number;
  sets: number;
  pain: boolean;
  hard: boolean;
  easy: boolean;
  light: boolean;
  tempo: string | null;
  perSide: boolean;
}

// Una marca por variante y turno dentro de los 24 cierres recientes del ciclo.
// No se guardan series hipotéticas ni se crea una segunda copia del historial.
export function homeMarks(items: SessionItemDTO[], light: boolean) {
  const marks: Record<string, HomeMark> = {};
  for (const { home, done, ex_id, plan, prediction, split } of items) {
    if (!home) continue;
    const valid = done.filter(
      (s) =>
        s.confirmed === true &&
        s.confidence_level !== 'estimated' &&
        s.homeUnit === home.unit &&
        s.kg === 0 &&
        Number.isInteger(s.reps) &&
        s.reps > 0 &&
        s.reps <= 100,
    );
    if (!valid.length) continue;
    const { maxPain, minTech } = ratings(valid);
    const pain = maxPain !== null && maxPain >= 2;
    const count = Math.min(...valid.map((s) => s.reps));
    const hard =
      valid.some((s) => s.homeEffort === 'hard') ||
      (minTech !== null && minTech <= 3) ||
      count < plan.rep_min;
    const complete = !split && valid.length === prediction.sets && valid.length === done.length;
    marks[ex_id] = {
      unit: home.unit,
      perSide: !!home.perSide,
      tempo: plan.tempo,
      count,
      sets: valid.length,
      pain,
      hard,
      light: light || !complete,
      easy:
        complete &&
        !light &&
        !hard &&
        !pain &&
        !valid.some((s) => s.pain !== null && s.pain > 0) &&
        valid.at(-1)?.homeEffort === 'easy' &&
        count >= prediction.reps,
    };
  }
  return Object.keys(marks).length ? { home: marks } : {};
}

// La memoria corporal viaja sin rachas, jornadas ni calendario del plan anterior.
export function carryHome(state: Pick<UserState,'homeCarry'|'recentTraining'>) {
  return [...(state.homeCarry ?? []), ...(state.recentTraining ?? [])]
    .filter(t => t.home).slice(-24)
    .map(({date, home}) => ({date, home, key: '', good: false, easy: []}));
}

export function recentHomeMarks(
  home: HomeExercise, id: string, date: string, history: UserState['recentTraining'],
) {
  const since = addDays(date, -21);
  return (history ?? [])
    .flatMap((turn) => {
      const mark = turn.home?.[id];
      return mark &&
        turn.date < date &&
        turn.date >= since &&
        mark.unit === home.unit &&
        mark.perSide === !!home.perSide
        ? [{ date: turn.date, mark }]
        : [];
    })
    .reverse();
}

export function homePlan(
  item: PlanItem,
  home: HomeExercise,
  id: string,
  date: string,
  history: UserState['recentTraining'],
  light: boolean,
): Prediction {
  const base = homeTarget(item, home);
  const seen = recentHomeMarks(home, id, date, history);
  const last = seen[0]?.mark;
  if (last?.pain)
    return {
      ...base,
      action: 'cut_pain',
      reason_simple: 'Reportaste dolor. Si sigue, omite este movimiento.',
    };
  if (light) return { ...base, action: 'deload', reason_simple: 'Hoy sigue el objetivo suave del plan.' };
  if (!last || home.mode !== 'fuerza') return base;
  if (last.hard)
    return {
      ...base,
      reps: Math.min(last.count, item.rep_min),
      swap_to: home.easier,
      reason_simple: home.easier
        ? 'La última vez costó. Puedes elegir una variante más sencilla.'
        : 'La última vez costó. Haz solo lo que puedas controlar.',
    };
  if (last.light || last.sets !== item.sets || last.tempo !== item.tempo) return base;
  const previous = seen.find((x) => x.date < seen[0]!.date)?.mark;
  const repeat = last.easy && previous?.easy && previous.sets === last.sets && previous.tempo === last.tempo;
  if (home.unit === 'reps' && repeat && last.count >= item.rep_max && previous.count >= item.rep_max && home.harder)
    return {
      ...base,
      reps: item.rep_max,
      swap_to: home.harder,
      reason_simple: 'Alcanzaste el máximo con facilidad en dos días.',
    };
  if (home.unit !== 'reps' && home.unit !== 's') return base;
  const held = Math.min(item.rep_max, Math.max(item.rep_min, last.count));
  if (!last.easy || held >= item.rep_max) return { ...base, reps: held };
  const reps = Math.min(held + (home.unit === 's' ? 5 : 1), item.rep_max);
  return {
    ...base,
    reps,
    action: 'reps_up',
    undoReps: held,
    reason_simple: COPY.coachPush
  };
}

export function homeDaily(base: Prediction, item: PlanItem, protect: boolean, pain: boolean): Prediction {
  if (pain || base.action === 'cut_pain')
    return {
      ...base,
      action: 'cut_pain',
      undoReps: undefined,
      swap_to: undefined,
      reps: Math.min(base.reps, item.rep_min),
      reason_simple: 'Si hay dolor, detén este movimiento. Puedes continuar con otro que no moleste.',
    };
  if (!protect) return base;
  return {
    ...base,
    action: 'hold',
    undoReps: undefined,
    swap_to: undefined,
    reps: Math.min(base.reps, item.rep_min),
    reason_simple: 'Hoy ve con calma. Mantén el movimiento cómodo y sin forzar.',
  };
}

// Se compara la serie más corta de la última sesión de cada semana, incluso si cambió el día.
export function compareHome(
  history: UserState['recentTraining'],
  monday: string,
  today: string,
  catalog: ReadonlyMap<string, Exercise>,
) {
  const since = addDays(monday, -7);
  const now = new Map<string, HomeMark>(),
    before = new Map<string, HomeMark>();
  for (const turn of history ?? []) {
    if (turn.date < since || turn.date > today) continue;
    for (const [id, mark] of Object.entries(turn.home ?? {})) {
      if (!mark.light) (turn.date < monday ? before : now).set(id, mark);
    }
  }
  return [...now].flatMap(([id, mark]) => {
    const was = before.get(id),
      ex = catalog.get(id);
    if (
      !ex?.meta_obj.home ||
      !was ||
      was.unit !== mark.unit ||
      was.perSide !== mark.perSide ||
      was.sets !== mark.sets ||
      was.tempo !== mark.tempo
    )
      return [];
    return [
      ex.name +
        ' · ' +
        was.count +
        ' → ' +
        mark.count +
        ' ' +
        mark.unit +
        (mark.perSide ? ' por lado' : '') +
        ' · ' +
        mark.sets +
        (mark.sets === 1 ? ' serie' : ' series'),
    ];
  });
}
