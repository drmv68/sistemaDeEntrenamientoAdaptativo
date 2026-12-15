import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel } from '@/lib/excelPlanParser';
import { AdaptiveEngine } from '@/engines';
import { catalog } from '@/lib/cycle';
import { emptyUserState, type UserPublic } from '@/types/contracts';
import { userRepo } from '@/services/userRepo';
import { planService } from '@/services/planService';
vi.mock('server-only', () => ({}));
afterEach(() => vi.restoreAllMocks());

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

describe('planService.updateGoal', () => {
  it('limpia adaptaciones automáticas del objetivo anterior sin borrar ajustes manuales ni de dolor', async () => {
    const user: UserPublic = {
      id: '1001',
      name: 'Daniel',
      sex: 'M',
      weight_kg: 78,
      height_cm: 180,
      level: 'intermedio',
      state_obj: { ...emptyUserState(), active_plan_id: 'plan-1', active_goal: 'strength' },
    };
    vi.spyOn(userRepo, 'getPublic').mockResolvedValue(user);
    vi.spyOn(userRepo, 'getPlanOverrides').mockResolvedValue({
      user_id: '1001',
      plan_id: 'plan-1',
      goal: 'strength',
      overrides_obj: {
        press_banca: { rep_min: 6, rep_max: 8, goal: 'strength', source: 'auto', updated_at: '2026-12-14' },
        curl_biceps: { rep_min: 12, rep_max: 15, source: 'auto', reason: 'Molestia moderada', updated_at: '2026-12-14' },
        remo_barra: { sets: 4, source: 'user', updated_at: '2026-12-14' },
      },
    });
    const saveOv = vi.spyOn(userRepo, 'savePlanOverrides').mockResolvedValue();
    vi.spyOn(userRepo, 'saveState').mockResolvedValue();

    await planService.updateGoal('1001', 'muscle');
    const saved = saveOv.mock.calls[0]?.[0];
    expect(saved?.goal).toBe('muscle');
    expect(saved?.overrides_obj).not.toHaveProperty('press_banca');
    expect(saved?.overrides_obj).toHaveProperty('curl_biceps');
    expect(saved?.overrides_obj).toHaveProperty('remo_barra');
  });
});
