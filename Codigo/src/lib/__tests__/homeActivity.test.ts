import { it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseAndValidateExcel } from '../excelPlanParser';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { homeActivity } from '@/engines/homeActivity';
import type { SessionLog } from '@/types/contracts';
vi.mock('server-only', () => ({}));
const parsed = parseAndValidateExcel(readFileSync('data/plans/Vitalidad_En_Casa_12S.xlsx'), CATALOG_BY_ID);
const plan = parsed.plan!;
const ex = new Map(parsed.exercises.map((e) => [e.id, e]));
const today = '2026-12-26';
function log(id: string, day = 'lun_am') {
  return {
    plan_id: plan.id,
    week_num: 1,
    day_key: day,
    session_date: today,
    log_obj: { sets: [{ id: 'a', ex_id: id, reps: 12, homeEffort: 'hard' }], swaps: {} },
  } as unknown as SessionLog;
}
const map = (logs: SessionLog[]) => homeActivity(plan, 1, logs, ex, {}, today)!;
it('no calcula actividad de casa en un plan de gimnasio', () => {
  expect(
    homeActivity({ ...plan, plan_obj: { ...plan.plan_obj, bodyweight: false } }, 1, [], ex, {}, today),
  ).toBeUndefined();
});
it('cuenta cardio opcional como actividad sin completar objetivos de fuerza', () => {
  const row = map([log('vit_bici', 'dom_am')]).find((r) => r.muscle === 'cuadriceps')!;
  expect(row).toMatchObject({ state: 'active', done: 0 });
  expect(row.sources[0]).toMatchObject({ unit: 'min', amount: 12 });
});
it('respeta la unidad y el esfuerzo sin duplicar series ni usar otras semanas', () => {
  const l = log('vit_puente');
  const rows = map([l, l, { ...l, week_num: 2 }]);
  const row = rows.find((r) => r.muscle === 'gluteo')!;
  expect(row.state).toBe('work');
  expect(row.sources[0]).toMatchObject({ amount: 12, sets: 1, hard: 1 });
  expect(rows.filter((r) => r.sources.length).length).toBeGreaterThan(1);
});
it('omite pendientes, estimaciones y registros futuros', () => {
  const l = log('vit_silla');
  expect(
    map([
      { ...l, session_date: '2027-01-01' },
      { ...l, log_obj: { ...l.log_obj, pending_close: true } },
      { ...l, log_obj: { ...l.log_obj, retroactive: true } },
    ]).every((r) => r.state === 'pending'),
  ).toBe(true);
});
it('una semana completa cubre cada objetivo obligatorio', () => {
  const logs = Object.entries(plan.plan_obj.weeks[1]!).map(([day, items]) => {
    const l = log('', day);
    l.log_obj.sets = items.flatMap((item) =>
      Array.from({ length: item.sets }, (_, i) => ({
        ...l.log_obj.sets[0]!,
        id: day + item.ex_id + i,
        ex_id: item.ex_id,
      })),
    );
    return l;
  });
  const goals = map(logs).filter((r) => r.target);
  expect(goals.length).toBeGreaterThan(5);
  expect(goals.every((r) => r.state === 'goal')).toBe(true);
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BodyMapSVG } from '@/ui/visuals/BodyMapSVG';
it('separa los dos mapas y muestra los minutos de bici en casa', () => {
  const common = { strength: [], weightKg: 78, heightCm: 174, volume: [] };
  const render = (homeZones?: ReturnType<typeof map>) =>
    renderToStaticMarkup(createElement(BodyMapSVG, { ...common, homeZones }));
  const home = render(map([log('vit_bici', 'dom_am')]));
  expect(home).toContain('12 min');
  expect(home).toContain('data-muscle="cuadriceps"');
  expect(home).toContain('#83c7ff');
  expect(render()).not.toContain('Ver actividad de la zona');
  expect(render()).not.toContain('Movilidad o activación');
});

it.each(['vit_puente','vit_puente1'])('vincula el sustituto %s una sola vez', (variant) => {
  const item = plan.plan_obj.weeks[1]!.lun_am![0]!;
  const l = log(variant);
  l.log_obj.swaps[item.ex_id] = variant;
  expect(map([l]).find(r=>r.muscle==='gluteo')?.done).toBe(1);
});
