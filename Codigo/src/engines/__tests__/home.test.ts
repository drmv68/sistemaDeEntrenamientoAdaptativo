import { describe, expect, it } from 'vitest';
import type { Exercise, PlanItem, SessionItemDTO, SetLog } from '@/types/contracts';
import { homeTarget } from '../home';
import { BaselineEngine } from '../BaselineEngine';
import { VolumeMatrixEngine } from '../VolumeMatrixEngine';
import { movementSeconds } from '../pacing';
import { validateTrainingEvidence } from '../evidence';
import { alternatives } from '../substitution';
import { best } from '../summary';

const plan: PlanItem = {
  order: 1,
  ex_id: 'plancha',
  sets: 2,
  rep_min: 20,
  rep_max: 30,
  rir: 2,
  rest_s: 60,
  tempo: null,
  technique: 'normal',
};
const ex: Exercise = {
  id: 'plancha',
  name: 'Plancha',
  step_kg: 0,
  is_compound: true,
  base_ratio: 0,
  meta_obj: {
    home: { unit: 's', mode: 'pilates' },
    muscles: { core: 1 },
    substitutes: ['gym'],
    simple_tip: '',
    tech_science: '',
  },
};
describe('Sesiones sin carga externa', () => {
  it('conserva la cantidad y las series prescritas sin estimar kilos', () => {
    const engine = new BaselineEngine({ sex: 'M', weight_kg: 78, level: 'intermedio' });
    expect(engine.compute({ exercise: ex, stepOverride: 5, target: { reps: 20, rir: 2 } }).kg).toBe(0);
    const prediction = homeTarget(plan, ex.meta_obj.home!);
    expect(prediction).toMatchObject({ kg: 0, sets: 2, reps: 20 });
    expect(
      movementSeconds({ plan, prediction, home: { ...ex.meta_obj.home, perSide: true } } as SessionItemDTO),
    ).toBe(40);
  });
  it('no infiere una máquina ni confunde Pilates con volumen de hipertrofia', () => {
    const gym = { ...ex, id: 'gym', base_ratio: 0.3, meta_obj: { ...ex.meta_obj, home: undefined } };
    const map = new Map([
      ['gym', gym],
      [ex.id, ex],
    ]);
    expect(alternatives(ex.id, map, true).map((s) => s.id)).toEqual([ex.id]);
    const engine = new VolumeMatrixEngine({ exercises: [ex, gym] });
    expect(engine.compute({ gym: 2, plancha: 3 }).find((m) => m.muscle === 'core')?.direct).toBe(2);
  });
  it('un registro corporal incluso con kilos inválidos no crea récord ni señal de fuerza', () => {
    const set = { homeUnit: 'reps', kg: 40, reps: 8, ex_id: 'silla' } as SetLog;
    expect(validateTrainingEvidence(set)).toBe(false);
    expect(best([set]).size).toBe(0);
  });
});

import { homePlan, homeDaily, homeMarks, compareHome } from '../home';
import type { HomeExercise, UserState } from '@/types/contracts';
const home: HomeExercise = { unit: 'reps', mode: 'fuerza', harder: 'libre', easier: 'ayuda' };
const squat = { ...plan, ex_id: 'silla', rep_min: 8, rep_max: 18 };
function day(
  date: string,
  count: number,
  effort: 'easy' | 'hard' | null,
  pain: number | null = null,
  light = false,
) {
  const target = {
    plan: squat,
    ex_id: 'silla',
    prediction: homeTarget(squat, home),
    home,
    done: [1, 2].map((set_idx) => ({
      set_idx,
      homeUnit: 'reps',
      kg: 0,
      reps: count,
      pain,
      tech: null,
      confirmed: true,
      homeEffort: effort,
    })),
  } as SessionItemDTO;
  return { date, key: 'lun_am', good: false, easy: [], ...homeMarks([target], light) };
}
const next = (history: UserState['recentTraining']) =>
  homePlan(squat, home, 'silla', '2026-12-24', history, false);
const a = day('2026-12-14', 19, 'easy');
const b = day('2026-12-21', 20, 'easy');
it('solo propone cambiar de variante con dos días fáciles en el techo del plan', () => {
  expect(next([a]).swap_to).toBeUndefined();
  expect(next([a, a]).swap_to).toBeUndefined();
  expect(next([a, day(b.date, 18, 'easy')]).swap_to).toBe('libre');
  expect(next([a, day(b.date, 17, 'easy')]).swap_to).toBeUndefined();
  expect(next([a, b])).toMatchObject({ kg: 0, sets: 2, swap_to: 'libre' });
  expect(next([a, day(b.date, 20, null)]).swap_to).toBeUndefined();
  expect(next([a, day(b.date, 20, 'easy', null, true)]).swap_to).toBeUndefined();
});
it('separa cansancio, molestias, falta de datos y un aumento acotado', () => {
  expect(next([day(b.date, 12, 'hard')])).toMatchObject({ reps: 8, swap_to: 'ayuda' });
  expect(next([day(b.date, 12, 'easy', 2)]).action).toBe('cut_pain');
  expect(next([day(b.date, 12, null)]).reps).toBe(12);
  expect(next([day(b.date, 12, 'easy')]).reps).toBe(13);
  expect(homeDaily(next([a, b]), squat, true, false).swap_to).toBeUndefined();
  expect(homeDaily(next([a, b]), squat, true, true).action).toBe('cut_pain');
});
it('compara el mismo ejercicio si rota de día y excluye una descarga', () => {
  const map = new Map([['silla', { ...ex, name: 'Silla', id: 'silla', meta_obj: { ...ex.meta_obj, home } }]]);
  expect(compareHome([a, { ...b, key: 'mie_am' }], b.date, '2026-12-24', map)[0]).toContain('19 → 20 reps');
  expect(compareHome([a, day(b.date, 12, null, null, true)], b.date, '2026-12-24', map)).toEqual([]);
});
