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
    getPublic: async (id: string) => ({
      state_obj: { plan_history:[{plan_id:'p',start:todayBogota(),end:null}], active_plan_id: id === 'active' ? 'p' : null, plan_start_date: todayBogota() },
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
