import { expect, it } from 'vitest';
import { emptyUserState, type PlanItem, type SetLog, type SessionLog, type Plan } from '@/types/contracts';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { DEFAULT_WARMUP_ITEMS } from '@/config/constants';
import {
  AdaptiveEngine,
  BaselineEngine,
  EffortInferenceEngine,
  NutritionEngine,
  epley,
  loadFor,
  repsFor,
  seriesEfforts,
} from '@/engines';
import { attendance } from '../adherence';
const date = '2026-12-14';
const item: PlanItem = {
  order: 1,
  ex_id: 'press_inclinado_30',
  sets: 3,
  rep_min: 10,
  rep_max: 12,
  rir: 2,
  technique: 'normal',
  tempo: null,
  rest_s: 90,
};
const sets: SetLog[] = [12, 12, 9].map((reps, i) => ({
  id: String(i),
  kg: 40,
  reps,
  ex_id: item.ex_id,
  rir: 2,
  tech: 4,
  effort_reported: false,
  pain: 0,
  set_idx: i + 1,
  done_at: date,
}));
const adaptive = new AdaptiveEngine({ today: date });
const memory = adaptive.updateMemory(undefined, sets, date, 3)!;
it('conserva las dos inversas y distingue esfuerzos por encima de 12 hasta 30', () => {
  for (const reps of [8, 10, 14, 18, 25, 28]) {
    const max = epley(40, reps, 2);
    expect(loadFor(max, reps, 2)).toBeCloseTo(40, 8);
    expect(repsFor(max, 40)).toBeCloseTo(reps + 2, 8);
  }
  expect(epley(40, 14, 2)).toBeGreaterThan(epley(40, 10, 2));
  expect(epley(40, 18)).toBeGreaterThan(epley(40, 14, 2));
  expect(epley(40, 40)).toBe(epley(40, 30));
});
it('distingue el esfuerzo de la primera y la última serie sin cambiar declaraciones', () => {
  expect(seriesEfforts(sets, 0)).toEqual([1, 0.5, 0]);
  expect(memory.e1rm).toBeCloseTo(epley(40, 12, 1), 2);
  expect(seriesEfforts([{ ...sets[0]!, effort_reported: true }, ...sets.slice(1)], 0)).toEqual([2, 0.5, 0]);
  expect(seriesEfforts([{ ...sets[0]!, kg: 45 }, ...sets.slice(1)], 0)).toEqual([0, 0.5, 0]); // Solo S2 y S3 comparten la carga final.
});
it('una carga redondeada nunca aumenta ni se queda igual por dolor 2 si hay un escalón inferior', () => {
  const predict = (kg: number) =>
    adaptive.predict(item, { ...memory, last_kg: kg, last_pain: 2, ewma: 80 }, kg, {
      step_kg: 5,
      is_deload: false,
      substitutes: [],
    });
  expect(predict(40).kg).toBe(35);
  expect(predict(5).kg).toBe(5);
});
it('conserva el volumen previo al pasar dos semanas', () => {
  const engine = new EffortInferenceEngine();
  const effectiveItem = { ...item, sets: 4 };
  const adjust = (when: string) =>
    engine.adaptOverride({
      goal: 'muscle',
      baseItem: item,
      effectiveItem,
      memory: { ...memory, stagnant_sessions: 5 },
      sets: [...sets, sets[2]!],
      date: when,
      existing: { sets: 4, updated_at: '2026-12-23' },
    });
  expect(adjust('2026-12-27')?.sets).toBe(4);
  expect(adjust('2026-12-28')?.sets).toBe(4);
});
it('transfiere fuerza afín con límites y prioriza la calibración propia', () => {
  const exercise = CATALOG_BY_ID.get(item.ex_id)!;
  const input = { exercise, target: { reps: 9, rir: 2 }, stepOverride: 0.01 };
  const cfg = { weight_kg: 80, level: 'intermedio' as const, sex: 'M' as const };
  const raw = new BaselineEngine(cfg).compute(input).kg;
  const engine = new BaselineEngine({
    ...cfg,
    catalog: CATALOG_BY_ID,
    history: { [exercise.meta_obj.substitutes[0]!]: { ...memory, ewma: 999 } },
  });
  expect(engine.compute(input).kg).toBeCloseTo(raw * 1.55, 1);
  expect(engine.compute({ ...input, memory }).source).toBe('memory');
  for (const w of DEFAULT_WARMUP_ITEMS) expect(CATALOG_BY_ID.has(w.ex_id)).toBe(true);
});
it.each([
  ['cut', -0.6],
  ['muscle', 0.4],
  ['balance', 0],
  ['strength', 0.2],
] as const)('aplica el objetivo %s a pesos diferentes', (goal, rate) => {
  for (const weight_kg of [50, 90]) {
    const result = new NutritionEngine().compute({
      goal,
      weight_kg,
      body_weights: [
        { date: '2026-12-07', kg: weight_kg * (1 - 2 * rate / 100) },
        { date, kg: weight_kg * (1 - rate / 100) },
        { date: '2026-12-21', kg: weight_kg },
      ],
      today: '2026-12-28',
    });
    expect(result.rate_pct_week).toBeCloseTo(rate);
    expect(result.kcal_adjust).toBe(0);
  }
});
it('cuenta las fuentes del turno unido, excluye pendientes y no penaliza opcionales', () => {
  const plan: Plan = {
    id: 'p',
    title: 'plan',
    weeks_total: 1,
    plan_obj: {
      description: '',
      priority: {},
      deload_weeks: [],
      schedule: { 1: ['lun_am', 'lun_pm'], 2: ['mar'] },
      optional_turns: ['lun_pm'],
      weeks: { 1: { lun_am: [item], lun_pm: [item], mar: [item] } },
    },
  };
  const state = emptyUserState();
  state.plan_start_date = date;
  state.turn_moves = [
    {
      mode: 'merge',
      week_monday: date,
      id: 'm',
      from_date: '2026-12-15',
      from_key: 'mar',
      to_date: date,
      to_key: 'lun_am',
    },
  ];
  const log: SessionLog = {
    id: '1',
    plan_id: 'p',
    user_id: 'a',
    session_date: date,
    day_key: 'lun_am',
    week_num: 1,
    status: 'solid',
    closed_at: date,
    log_obj: {
      sets,
      checkin: { sleep_h: 8, pain: 0, energy: 5 },
      swaps: {},
      merged: true,
      source_day_keys: ['lun_am', 'mar'],
    },
  };
  expect(attendance(plan, state, [log], date)).toEqual({ scheduled: 2, covered: 2, completed: 2, total: 3 });
  log.log_obj.pending_close = true;
  expect(attendance(plan, state, [log], date).covered).toBe(0);
});

it('usa la reserva calculada hasta 25 repeticiones y después prioriza el historial de esfuerzo', () => {
  const engine = new EffortInferenceEngine();
  const estimate = (reps: number) =>
    engine.compute({
      item,
      prev: { ...memory, ewma: epley(40, 29), learned_rir: 0 },
      sets: [{ ...sets[0]!, reps }],
    }).inferred_rir;
  expect(estimate(25)).toBeGreaterThan(0);
  expect(estimate(26)).toBe(0);
});
it('exige la reserva real del objetivo también en el segundo salto', () => {
  const mem = {
    ...memory,
    last_kg: 100,
    last_complete: true,
    last_reps: [12, 12, 12],
    last_rir: 2,
    inferred_rir: 2,
    e1rm: 145.95,
    samples: Array.from({ length: 4 }, () => ({ date, e1rm: 145.95 })),
  };
  const result = new AdaptiveEngine({ today: date, goal: 'balance', level: 'avanzado' }).predict(
    { ...item, rir: 0 },
    mem,
    100,
    { step_kg: 2.5, is_deload: false, substitutes: [] },
  );
  expect(result).toMatchObject({ kg: 102.5, rir: 2, evidence: { required: 143.5, steps: 1 } });
});

import { dailyAdjustment } from '../daily';
import { diagnose } from '../insights';
it('el chequeo pausa la subida sin acumular cambios ni crear series adicionales', () => {
  const checkin = { sleep_h: 4, energy: 1 as const, pain: 0 as const };
  const basis = {
    base: { kg: 55, sets: 3, reps: 10, rir: 2, action: 'up' as const, reason_simple: '' },
    lastKg: 50,
    tech: 4,
    limit: 12,
  };
  expect(dailyAdjustment(basis, checkin)).toMatchObject({ kg: 50, rir: 3, action: 'hold' });
  expect(dailyAdjustment(basis, { sleep_h: 8, energy: 5, pain: 2 })).toMatchObject({ kg: 50, rir: 3 });
  expect(dailyAdjustment(basis)).toEqual(basis.base);
  expect(
    dailyAdjustment(
      { ...basis, base: { ...basis.base, action: 'reps_up' } },
      { sleep_h: 8, energy: 5, pain: 0 },
    ).reason_simple,
  ).toContain('12');
  expect(
    new EffortInferenceEngine().adaptOverride({
      checkin,
      date,
      goal: 'muscle',
      memory: { ...memory, stagnant_sessions: 3 },
      sets: [sets[0]!, sets[1]!, sets[1]!],
      baseItem: item,
      effectiveItem: item,
    }),
  ).toBeUndefined();
});
it('cuatro turnos en la misma fecha no certifican cuatro días de estabilidad', () => {
  expect(diagnose([100, 99.9, 99.8, 99.7].map((e1rm) => ({ date, e1rm })))).toMatchObject({
    count: 1, stable: false, declining: false,
  });
});
it('no marca declive cuando la fuerza es estable en cuatro fechas', () => {
  expect(diagnose([100, 99.9, 99.8, 99.7].map((e1rm, i) => ({ date: '2026-12-' + (14+i), e1rm })))).toMatchObject({
    count: 4,
    stable: true,
    declining: false,
  });
});

import { intervalsByExercise, medianInterval, restStep } from '../pacing';
it('incluye las caídas y los cambios de peso, separa ejercicios y calcula la mediana par', () => {
  const logs = [0, 30, 90, 180, 330, 510, 1110, 1711].map((t, i) => ({
    ...sets[0]!,
    kg: 40 + i,
    reps: 12 - i,
    done_at: new Date(Date.parse(date) + 1000 * t).toISOString(),
  }));
  const times = intervalsByExercise(logs).get(item.ex_id)!;
  expect(times).toEqual([30, 60, 90, 150, 180, 600]);
  expect(medianInterval(times)).toBe(120);
  expect(medianInterval([120])).toBeNull();
  const step = { plan: item, ex_id: item.ex_id, is_compound: true, interval: 120 };
  expect(restStep(step).seconds).toBe(item.rest_s - 15);
  expect(restStep(step, { sleep_h: 4, energy: 1, pain: 0 }).seconds).toBe(item.rest_s + 20);
});

import { weeklySets } from '../VolumeMatrixEngine';
import { ScheduleAdvisorEngine } from '../ScheduleAdvisorEngine';
it('evita duplicar el volumen en un reintento y descarta cierres pendientes ajenos', () => {
  const log = {
    week_num: 1,
    closed_at: date,
    id: 'hoy',
    log_obj: { sets, pending_close: true },
  } as SessionLog;
  expect(weeklySets([log, { ...log, id: 'otro' }], 1, 'hoy')).toEqual({ [item.ex_id]: 3 });
  expect(weeklySets([log], 1)).toEqual({});
});
it('penaliza unir sobre un músculo saturado sin alterar las demás opciones', () => {
  const plan = new ScheduleAdvisorEngine({
    exercises: new Map(CATALOG_BY_ID),
    high: ['triceps'],
    intervalSec: 90,
    shifts: [],
    hasLateFatigue: false,
  });
  const day = (date: string, key: string, id: string) => ({
    date,
    turns: [{ key, label: key, started: false, items: [{ ...item, ex_id: id }] }],
  });
  const out = plan.compute({
    week: [day(date, 'lun', 'prensa_45'), day('2026-12-18', 'vie', 'ext_triceps_overhead')],
    from_date: date,
    from_key: 'lun',
  });
  expect(out.candidates[0]?.modes.find((m) => m.mode === 'merge')).toMatchObject({
    risk: 'high',
    recommended: false,
  });
});
it('no aumenta el volumen por estancamiento al cambiar de turno', () => {
  const result = new EffortInferenceEngine().adaptOverride({
    goal: 'muscle',
    date,
    sets,
    baseItem: item,
    effectiveItem: item,
    memory: { ...memory, stagnant_sessions: 4 },
  });
  expect(result).toBeUndefined();
});
it('distingue dos topes limpios de una sola sesión y respeta el esfuerzo declarado', () => {
  const full = sets.map((s) => ({ ...s, kg: 100, reps: 12 }));
  const first = adaptive.updateMemory(undefined, full, date, 3, 'normal', item)!;
  const second = adaptive.updateMemory(first, full, '2026-12-21', 3, 'normal', item)!;
  const predict = (m: typeof first) =>
    adaptive.predict(item, { ...m, inferred_rir: 1, last_rir: 1 }, 100, {
      step_kg: 1,
      is_deload: false,
      substitutes: [],
    });
  expect(predict(first).action).toBe('hold');
  expect(predict(second)).toMatchObject({ action: 'up', kg: 101, reps: 10 });
  expect(predict({ ...second, effort_reported: true }).action).toBe('hold');
  expect(predict({ ...second, last_tech: 3 }).action).toBe('hold');
  expect(adaptive.updateMemory(first, sets, date, 3, 'normal', item)?.ceiling).toBeUndefined();
});
it('ante un salto grande propone 13, luego 14 y no supera el límite ni ignora el cansancio', () => {
  const predict = (reps: number) =>
    adaptive.predict(item, { ...memory, last_reps: [reps, reps, reps], inferred_rir: 1 }, 40, {
      step_kg: 5,
      is_deload: false,
      substitutes: [],
    });
  const base = predict(12);
  expect(base).toMatchObject({ action: 'reps_up', kg: 40, reps: 13, bridge: true });
  expect(predict(13).reps).toBe(14);
  expect(predict(14)).toMatchObject({ action: 'hold', kg: 40, reps: 14 });
  expect(
    dailyAdjustment({ base, tech: 4, lastKg: 40, limit: 12 }, { sleep_h: 5, energy: 2, pain: 0 }).reps,
  ).toBe(12);
  expect(
    dailyAdjustment({ base, tech: 4, lastKg: 40, limit: 12 }, { sleep_h: 8, energy: 5, pain: 0 }),
  ).toEqual(base);
});
