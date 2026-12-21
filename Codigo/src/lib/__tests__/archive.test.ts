import { it, expect, vi, afterEach } from 'vitest';
import { planService } from '@/services/planService';
import { todayBogota } from '@/lib/calendar';
vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({
  id: 'p',
  title: 'Plan',
  weeks_total: 8,
  plan_obj: { archived: false, weeks: { 1: { keep: true } } },
}));
const saved = vi.hoisted(()=>({state: vi.fn(), overrides:vi.fn()}));
vi.mock('@/services/userRepo', () => ({
  userRepo: {
    getExercises: async () => new Map([['press',{id:'press',base_ratio:0.5}]]),
    getPublic: async (id: string) => ({
      weight_kg:80,sex:"M",level:"intermedio",
      state_obj: { e1rm_map:{},plan_history:[{plan_id:'p',start:todayBogota(),end:null}], active_plan_id: id === 'active' ? 'p' : null, plan_start_date: todayBogota() },
    }),
    getPlanOverrides: async () => ({goal:'muscle',overrides_obj:{a:{source:'user'}, b:{source:'auto'}}}),
    getLogs: async () => [{session_date:todayBogota(),plan_id:'p',week_num:1,closed_at:todayBogota(),log_obj:{sets:[{ex_id:'press',kg:40,reps:8}]}}],
    saveState:saved.state,
    savePlanOverrides:saved.overrides,
  },
}));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: structuredClone(db) }) }),
        order: async () => ({ data: [{ ...db, archived: String(db.plan_obj.archived) }] }),
      }),
      update: (patch: unknown) => ({
        eq: async () => {
          Object.assign(db, patch);
          return { error: null };
        },
      }),
    }),
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
});
it('archivar conserva el programa activo, impide nuevas altas y permite restaurar', async () => {
  vi.stubEnv('GYM_ADMIN_IDS', 'owner');
  await planService.archive('owner', 'p', true);
  expect(await planService.list('new')).toHaveLength(0);
  expect(await planService.list('active')).toMatchObject([{ active: true, archived: true }]);
  expect(await planService.list('owner')).toMatchObject([{ archived: true }]);
  await expect(planService.selectPlan('new', 'p')).rejects.toMatchObject({ code: 'archived' });
  await planService.archive('owner', 'p', false);
  expect(await planService.list('new')).toHaveLength(1);
  expect(db.plan_obj.weeks[1].keep).toBe(true);
});

it('conserva solo ajustes manuales y resume el ciclo cerrado',async()=>{
  await planService.selectPlan('active','p');
  expect(saved.overrides.mock.calls.at(-1)?.[0].overrides_obj).toEqual({a:{source:'user'}});
  expect(saved.state.mock.calls.at(-1)?.[1].plan_history[0]).toMatchObject({sessions:1,weeksTrained:1});
});
it('rechaza una calibración desproporcionada sin tocar la memoria',async()=>{
  saved.state.mockClear();
  await expect(planService.calibrate('new','press',400,8)).rejects.toMatchObject({code:'calibration'});
  expect(saved.state).not.toHaveBeenCalled();
});
it('calibra sin convertir el esfuerzo omitido en medición explícita',async()=>{
  await planService.calibrate('new','press',40,8);
  expect(saved.state.mock.calls.at(-1)?.[1].e1rm_map.press.shadow).toMatchObject({lower:1,measured:0});
});
it('limita las ediciones de incrementos a los permitidos',async()=>{
  await expect(planService.lightEdit('new',{type:'step',ex_id:'press',step:80})).rejects.toMatchObject({code:'edit_locked'});
  await planService.lightEdit('new',{type:'step',ex_id:'press',step:2.5});
  expect(saved.state.mock.calls.at(-1)?.[1].step_overrides.press).toBe(2.5);
});
