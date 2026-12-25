import { expect, it } from 'vitest';
import { AdaptiveEngine } from '../AdaptiveEngine';
import { validCalibration, unusualSet } from '../loadChecks';
import type { PlanItem, SetLog } from '@/types/contracts';

const item: PlanItem = {
  order: 1,
  ex_id: 'press',
  sets: 3,
  rep_min: 8,
  rep_max: 12,
  rir: 2,
  rest_s: 90,
  tempo: null,
  technique: 'normal',
};
const sets = (kg: number): SetLog[] =>
  [1, 2, 3].map((i) => ({
    id: String(i),
    set_idx: i,
    kg,
    reps: 12,
    rir: 2,
    ex_id: 'press',
    confirmed: true,
    source: 'web',
    tech: null,
    pain: null,
    done_at: '2026-12-01T12:00:00Z',
  }));
const engine = new AdaptiveEngine({ today: '2026-12-08' });
const mem = engine.updateMemory(undefined, sets(40), '2026-12-01', 3, 'normal', item)!;
const ctx = { is_deload: false, step_kg: 2.5, substitutes: [] };
it('aísla el salto de 40 a 100 hasta confirmación independiente', () => {
  const pending = engine.updateMemory(mem, sets(100), '2026-12-08', 3, 'normal', item)!;
  expect(pending.samples).toEqual(mem.samples);
  expect(engine.predict(item, pending, 40, ctx)).toMatchObject({ kg: 40, action: 'hold' });
  expect(engine.updateMemory(pending, sets(100), '2026-12-08', 3, 'normal', item)?.last_kg).toBe(40);
  expect(engine.updateMemory(pending, sets(100), '2026-12-15', 3, 'normal', item)?.last_kg).toBe(100);
  expect(
    engine.updateMemory(pending, sets(40), '2026-12-15', 3, 'normal', item)?.pending_jump,
  ).toBeUndefined();
});
it('calibración finita y comparable', () => {
  for (const kg of [0, -1, NaN, Infinity, 400, 1001])
    expect(validCalibration(kg, 10, 1, 40)).toBe(false);
  expect(validCalibration(45, 10, 1, 40)).toBe(true);
});
it('misma advertencia para dictado y edición manual', () => {
  expect(unusualSet(100, 12, 40, 12)).toBe(true);
  expect(unusualSet(40, 99, 40, 12)).toBe(true);
  expect(unusualSet(42.5, 12, 40, 12)).toBe(false);
});

import { cycleAt, currentOverride } from '../returnPlan';
it('jueves conserva siete días completos de semana 1', () => {
  const state = { plan_start_date: '2026-12-03' };
  expect(cycleAt(state, '2026-12-09').week).toBe(1);
  expect(cycleAt(state, '2026-12-10').week).toBe(2);
});
it('pausar diez días entre dos semanas conserva la semana y el historial sin duplicar turnos', () => {
  const day = (date: string) => ({ date, key: 'am', good: false, easy: [] });
  const state = { plan_start_date: '2026-12-01', recentTraining: [day('2026-12-03')] };
  const now = cycleAt(state, '2026-12-13');
  expect(now).toMatchObject({ returning: true, restart: false, week: 1 });
  const saved = { ...state, plan_pauses: now.pauses, recentTraining: [day('2026-12-13')] };
  expect(cycleAt(saved, '2026-12-13')).toEqual(now);
  expect(cycleAt(saved, '2026-12-03').week).toBe(1);
  expect(cycleAt(state, '2026-12-19').restart).toBe(false);
  expect(cycleAt(state, '2026-12-20').restart).toBe(true);
});
it('no incrementar en el regreso, reducir progresivamente y respetar el dolor', () => {
  const predict = (today: string) => new AdaptiveEngine({ today }).predict(item, mem, 40, ctx);
  expect(predict('2026-12-29').kg).toBeLessThan(40);
  expect(predict('2027-02-09').kg).toBeLessThan(predict('2026-12-29').kg);
  expect(
    new AdaptiveEngine({ today: '2027-02-09' }).predict(item, { ...mem, last_pain: 3 }, 40, ctx).action,
  ).toBe('cut_pain');
});
it('solo los cambios automáticos expiran al día 14', () => {
  const auto = { source: 'auto' as const, updated_at: '2026-12-01', sets: 2 };
  expect(currentOverride(auto, '2026-12-14')).toBe(auto);
  expect(currentOverride(auto, '2026-12-15')).toBeUndefined();
  expect(currentOverride({ ...auto, source: 'user' }, '2026-12-15')).toBeDefined();
});
it('un primer registro extremo no establece la referencia', () => {
  const pending = engine.updateMemory(undefined, sets(400), '2026-12-08', 3, 'normal', item, 40)!;
  expect(pending).toMatchObject({ last_kg: 40, samples: [], ewma: 0 });
  expect(engine.updateMemory(pending, sets(40), '2026-12-15', 3, 'normal', item, 40)?.ewma).toBe(
    mem.ewma,
  );
});

it('aísla una caída de 105 a 50–55 sin perder el historial ni recomendar 105', () => {
  const old = engine.updateMemory(undefined, sets(105), '2026-12-19', 3, 'normal', item)!;
  const lighter = sets(55).slice(0, 2);
  lighter[0]!.kg = 50;
  const candidate = engine.updateMemory(old, lighter, '2026-12-21', 2, 'normal', item)!;
  expect(candidate.samples).toEqual(old.samples);
  expect(candidate.ewma).toBe(old.ewma);
  expect(engine.predict(item, candidate, 105, ctx)).toMatchObject({ kg: 50, action: 'hold' });
  expect(engine.updateMemory(candidate, sets(50), '2026-12-21', 3, 'normal', item)?.last_kg).toBe(105);
  expect(engine.updateMemory(candidate, sets(50), '2026-12-24', 3, 'normal', item)?.last_kg).toBe(50);
});
it('conserva la alerta de dolor al aislar una caída extrema', () => {
  const low = sets(15).map(s => ({ ...s, pain: 2 as const }));
  expect(engine.updateMemory(mem, low, '2026-12-08', 3, 'normal', item)).toMatchObject({last_pain:2,pain_guard:2,ewma:mem.ewma});
});
