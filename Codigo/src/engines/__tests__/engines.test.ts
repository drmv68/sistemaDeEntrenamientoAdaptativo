import { describe, expect, it } from 'vitest';
import { CATALOG_BY_ID, EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import {
  AdaptiveEngine,
  BaselineEngine,
  NutritionEngine,
  PlainLanguageAdapter,
  ReadinessEngine,
  VolumeMatrixEngine,
  epley,
  roundTo,
} from '@/engines';
import type { ExerciseMemory, Plan, PlanItem, SetLog } from '@/types/contracts';

const makeItem = (over: Partial<PlanItem> = {}): PlanItem => ({
  order: 1,
  ex_id: 'press_inclinado_30',
  sets: 3,
  rep_min: 8,
  rep_max: 12,
  rir: 2,
  rest_s: 120,
  tempo: '3-1-1-0',
  technique: 'normal',
  ...over,
});

const makeSet = (over: Partial<SetLog> = {}): SetLog => ({
  id: 's1',
  ex_id: 'press_inclinado_30',
  set_idx: 1,
  kg: 25,
  reps: 10,
  rir: 2,
  pain: 0,
  tech: 4,
  done_at: '2026-12-14T10:00:00Z',
  ...over,
});

describe('math & BaselineEngine', () => {
  it('dampens epley reps+rir above 12 and rounds cleanly', () => {
    expect(epley(100, 10, 2)).toBeCloseTo(140, 2);
    expect(epley(100, 20, 5)).toBeCloseTo(100 * (1 + (12 + 8 * Math.log(1 + 13 / 8)) / 30), 6);
    expect(roundTo(23.7, 2.5)).toBe(22.5);
    expect(roundTo(23.8, 2.5)).toBe(25);
  });

  it('estimates initial load by sex/level and calibrates from test', () => {
    const press = CATALOG_BY_ID.get('press_inclinado_30')!;
    const mEng = new BaselineEngine({ sex: 'M', weight_kg: 80, level: 'intermedio' });
    const fEng = new BaselineEngine({ sex: 'F', weight_kg: 60, level: 'novato' });

    expect(mEng.compute({ exercise: press, target: { reps: 8, rir: 2 } })).toEqual({
      kg: 17.5,
      source: 'estimate',
    });
    expect(fEng.compute({ exercise: press, target: { reps: 8, rir: 2 } }).kg).toBe(7.5);

    const mem = mEng.fromTest(26, 9, 1, '2026-12-14');
    const fromMem = mEng.compute({ exercise: press, memory: mem, target: { reps: 10, rir: 2 } });
    expect(fromMem.source).toBe('memory');
    expect(fromMem.kg).toBe(25);

    const adaptive = new AdaptiveEngine({ today: '2026-12-14' });
    const firstSessionPred = adaptive.predict(
      makeItem({ rep_min: 10, rep_max: 12, rir: 2 }),
      mem,
      fromMem.kg,
      { is_deload: false, step_kg: press.step_kg, substitutes: [] },
    );
    expect(firstSessionPred.kg).toBe(25);
    expect(firstSessionPred.action).toBe('new');
  });
});

describe('AdaptiveEngine', () => {
  const eng = new AdaptiveEngine({ today: '2026-12-14' });
  const item = makeItem();
  const baseMem: ExerciseMemory = {
    e1rm: 35,
    ewma: 35,
    slope: 0.5,
    sd: 0.5,
    last_kg: 25,
    last_reps: [10, 10, 10],
    last_rir: 2,
    last_pain: 0,
    last_tech: 4,
    drops_in_row: 0,
    samples: [{ date: '2026-12-07', e1rm: 35 }],
    updated: '2026-12-07',
  };

  it('progresa desde el promedio y conserva el tope', () => {
    const ctx = { is_deload: false, step_kg: 2.5, substitutes: [] };
    for (const [last_reps, reps] of [[[12,9,8],10], [[11,11,11],12], [[12,12,11],12]] as const)
      expect(eng.predict(item, {...baseMem, last_reps:[...last_reps]}, 20, ctx).reps).toBe(reps);
  });

  it('covers all 6 prediction rules in priority order', () => {
    const ctx = { is_deload: false, step_kg: 2.5, substitutes: ['press_pecho_maquina'] };

    // 1. new
    expect(eng.predict(item, undefined, 20, ctx).action).toBe('new');
    // 2. pain === 2 -> sube reps con peso más suave; pain === 3 -> cut_pain + sustituto; pain > 3 -> ignorado
    const pain2Pred = eng.predict(item, { ...baseMem, last_pain: 2 }, 20, ctx);
    expect(pain2Pred.action).toBe('consolidate');
    expect(pain2Pred.reps).toBe(10);
    const pain3Pred = eng.predict(item, { ...baseMem, last_pain: 3 }, 20, ctx);
    expect(pain3Pred.action).toBe('cut_pain');
    expect(pain3Pred.kg).toBe(22.5);
    expect(pain3Pred.swap_to).toBe('press_pecho_maquina');
    expect(eng.predict(item, { ...baseMem, last_pain: 5 }, 20, ctx).action).toBe('reps_up');
    // 3. deload
    const deloadPred = eng.predict(item, baseMem, 20, { ...ctx, is_deload: true });
    expect(deloadPred.action).toBe('deload');
    expect(deloadPred.sets).toBe(2);
    expect(deloadPred.rir).toBe(3);
    // 4. up
    const upPred = eng.predict(item, { ...baseMem, last_reps: [12, 12, 12] }, 20, ctx);
    expect(upPred.action).toBe('up');
    expect(upPred.kg).toBe(27.5);
    expect(upPred.reps).toBe(8);
    // 5. consolidate (bajo min o técnica <= 2)
    expect(eng.predict(item, { ...baseMem, last_reps: [10, 7, 7] }, 20, ctx).action).toBe('consolidate');
    expect(eng.predict(item, { ...baseMem, last_tech: 2 }, 20, ctx).action).toBe('consolidate');
    // 6. reps_up
    const repsUp = eng.predict(item, baseMem, 20, ctx);
    expect(repsUp.action).toBe('reps_up');
    expect(repsUp.reps).toBe(11);
  });

  it('respeta descargas de Excel y no sube si falta una serie', () => {
    const ctx = { is_deload: true, step_kg: 2.5, substitutes: [], scheduled: true };
    expect(eng.predict({ ...item, sets: 2, rir: 4 }, baseMem, 20, ctx)).toMatchObject({ sets: 2, rir: 4 });
    expect(
      eng.predict(item, { ...baseMem, last_reps: [12] }, 20, { ...ctx, is_deload: false, scheduled: false })
        .action,
    ).toBe('hold');
    expect(eng.project({ ...baseMem, slope: -1 }, 1)[0]?.e1rm).toBe(34);
    expect(eng.updateMemory(undefined, [makeSet({ ex_id: 'cardio_zona2' })])).toBeUndefined();
    expect(eng.updateMemory(undefined, [makeSet({ ex_id: 'caminata_granjero' })])).toBeUndefined();
  });

  it.each(['myo_reps', 'rest_pause', 'drop_set', 'cluster', 'stretched_partials'] as const)(
    'evalúa la serie principal de %s sin perder los controles de esfuerzo y seguridad',
    (technique) => {
      const ctx = { is_deload: false, step_kg: 2.5, substitutes: [] };
      const target = makeItem({ technique });
      const predict = (patch: Partial<ExerciseMemory>) =>
        eng.predict(target, { ...baseMem, last_reps: [12, 5, 3], ...patch }, 20, ctx).action;
      expect(predict({})).toBe('up');
      for (const patch of [
        { last_reps: [11, 12, 12] },
        { last_complete: false },
        { last_pain: 2 },
        { last_pain: 3 },
        { last_rir: 0 },
        { last_tech: 3 },
      ])
        expect(predict(patch)).not.toBe('up');
      expect(eng.predict(item, { ...baseMem, last_reps: [12, 5, 3] }, 20, ctx).action).not.toBe('up');
    },
  );
  it('en drop set usa el peso inicial y admite bajadas solo con la secuencia completa', () => {
    const sets = [makeSet({ set_idx: 2, reps: 6, kg: 15 }), makeSet({ set_idx: 1, reps: 12, kg: 25 })];
    const memory = eng.updateMemory(undefined, sets, undefined, 2, 'drop_set')!;
    expect(memory).toMatchObject({ last_kg: 25, last_reps: [12, 6], last_complete: true });
    expect(
      eng.predict(makeItem({ technique: 'drop_set', sets: 2 }), memory, 20, {
        is_deload: false,
        step_kg: 2.5,
        substitutes: [],
      }),
    ).toMatchObject({ action: 'up', kg: 27.5 });
    expect(eng.updateMemory(undefined, sets, undefined, 2, 'normal')?.last_complete).toBe(false);
    expect(eng.updateMemory(undefined, sets, undefined, 3, 'drop_set')?.last_complete).toBe(false);
    expect(
      eng.updateMemory(undefined, [...sets, makeSet({ set_idx: 3, kg: 20 })], undefined, 3, 'drop_set')
        ?.last_complete,
    ).toBe(false);
  });

  it('updates EWMA, detects consecutive drops and projects forward', () => {
    const mem1 = eng.updateMemory(baseMem, [makeSet({ kg: 20, reps: 8, rir: 1 })], '2026-12-14')!;
    expect(mem1.drops_in_row).toBe(1);
    const mem2 = eng.updateMemory(mem1, [makeSet({ kg: 17.5, reps: 8, rir: 1 })], '2026-12-21')!;
    expect(mem2.drops_in_row).toBe(2);
    expect(eng.needsDeload([mem2], 1)).toBe(true);
    expect(eng.needsDeload([baseMem], 3)).toBe(true);
    expect(eng.project(baseMem, 3)).toHaveLength(3);
  });
});

describe('VolumeMatrixEngine, ReadinessEngine, NutritionEngine & PlainLanguageAdapter', () => {
  it('computes fractional sets (1.0 direct, 0.5 indirect)', () => {
    const volEng = new VolumeMatrixEngine({
      exercises: EXERCISE_CATALOG,
      priority: { pecho_sup: 1, triceps: 1 },
    });
    const out = volEng.compute({ press_inclinado_30: 4, ext_triceps_overhead: 6 });
    const pecho = out.find((m) => m.muscle === 'pecho_sup')!;
    const triceps = out.find((m) => m.muscle === 'triceps')!;
    expect(pecho.direct).toBe(4);
    expect(triceps.direct).toBe(6);
    expect(triceps.indirect).toBe(4);
    expect(triceps.fractional).toBe(8);

    const miniPlan: Plan = {
      id: 'p1',
      title: 'Test',
      weeks_total: 1,
      plan_obj: {
        description: '',
        deload_weeks: [],
        priority: { triceps: 1 },
        schedule: { '1': ['lun'] },
        weeks: { '1': { lun: [makeItem({ sets: 4 })] } },
      },
    };
    expect(volEng.planWeekVolume(miniPlan, 1).find((m) => m.muscle === 'triceps')?.indirect).toBe(4);
  });

  it('classifies readiness and clamps nutrition adjustments to ±200 kcal', () => {
    const rEng = new ReadinessEngine();
    expect(
      rEng.compute({
        checkin: { sleep_h: 8, energy: 5, pain: 0 },
        perf: [{ session_e1rm: 42, ewma_prev: 38, sd: 1 }],
      }).status,
    ).toBe('fire');
    expect(
      rEng.compute({
        checkin: { sleep_h: 4, energy: 1, pain: 2 },
        perf: [{ session_e1rm: 30, ewma_prev: 38, sd: 2 }],
      }).status,
    ).toBe('tired');

    const nEng = new NutritionEngine();
    const nOut = nEng.compute({
      today: '2026-12-22',
      goal: 'muscle',
      weight_kg: 78,
      start_date: '2026-12-01',
      body_weights: [
        { date: '2026-12-01', kg: 78.0 },
        { date: '2026-12-08', kg: 78.0 },
        { date: '2026-12-15', kg: 78.0 },
      ],
    });
    expect(nOut.kcal_adjust).toBe(200);

    const press = CATALOG_BY_ID.get('press_inclinado_30')!;
    expect(PlainLanguageAdapter.tempo('3-1-1-0')).toContain('3 s');
    expect(PlainLanguageAdapter.layer1(makeItem(), press).length).toBeGreaterThan(10);
  });
});
