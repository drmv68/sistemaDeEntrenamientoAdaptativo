import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel } from '../excelPlanParser';
import { attendance } from '@/engines/adherence';
import { emptyUserState } from '@/types/contracts';
vi.mock('server-only', () => ({}));

const result = parseAndValidateExcel(readFileSync('data/plans/Vitalidad_En_Casa_12S.xlsx'), CATALOG_BY_ID);
it('Vitalidad tiene 60 turnos obligatorios y fines de semana opcionales', () => {
  expect(result.errors.slice(0,3)).toEqual([]);
  expect(result.exercises).toHaveLength(49);
  const plan = result.plan!;
  expect(plan.plan_obj.optional_turns).toEqual(['sab_am','dom_am']);
  expect(plan.plan_obj.deload_weeks).toEqual([4,8,11]);
  expect(attendance(plan, {...emptyUserState(), plan_start_date:'2026-12-14'}, [], '2027-03-07')).toMatchObject({scheduled:60,total:84});
});
it('cada turno se puede completar sin kilos y la bici permite caminar', () => {
  const catalog = new Map(result.exercises.map(e => [e.id,e]));
  expect(catalog.get('vit_bici')?.meta_obj.substitutes).toContain('vit_caminar');
  for (const week of Object.values(result.plan!.plan_obj.weeks)) {
    expect(Object.keys(week)).toHaveLength(7);
    expect(week.dom_am?.[0]?.ex_id).toBe('vit_bici');
    for (const items of Object.values(week)) {
      for (const item of items) {
        const ex = catalog.get(item.ex_id)!;
        expect(ex.step_kg).toBe(0);
        expect(ex.meta_obj.simple_tip.length).toBeGreaterThan(75);
      }
    }
  }
});
