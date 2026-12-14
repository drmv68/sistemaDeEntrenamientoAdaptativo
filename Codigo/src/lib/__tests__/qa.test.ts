import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel } from '@/lib/excelPlanParser';
import { AdaptiveEngine } from '@/engines';
import { catalog } from '@/lib/cycle';
vi.mock('server-only', () => ({}));

describe('regresiones de la rutina original', () => {
  const parsed = parseAndValidateExcel(readFileSync('data/plans/vacacional_8s.xlsx'), CATALOG_BY_ID);
  const plan = parsed.plan!;
  it('reconoce la biblioteca de 46 ejercicios, con prioridad de los pasos del plan', () => {
    const map = catalog(
      { ...plan, plan_obj: { ...plan.plan_obj, exercises: parsed.exercises } },
      new Map(CATALOG_BY_ID),
    );
    expect(parsed.exercises.length).toBe(46);
    for (const ex of parsed.exercises) expect(map.get(ex.id)?.step_kg).toBe(ex.step_kg);
  });
  it.each([4, 8])('mantiene las 90 series de la semana %i', (week) => {
    const engine = new AdaptiveEngine({ today: '2026-12-14' });
    const items = Object.values(plan.plan_obj.weeks[String(week)]!).flat();
    const count = items.reduce(
      (n, item) =>
        n +
        engine.predict(item, undefined, 20, {
          scheduled: true,
          is_deload: true,
          step_kg: 2.5,
          substitutes: [],
        }).sets,
      0,
    );
    expect(count).toBe(90);
  });
});
