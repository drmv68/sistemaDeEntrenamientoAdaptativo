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
vi.mock('@/services/userRepo', () => ({
  userRepo: {
    getPublic: async (id: string) => ({
      state_obj: { active_plan_id: id === 'active' ? 'p' : null, plan_start_date: todayBogota() },
    }),
    getPlanOverrides: async () => null,
    savePlanOverrides: async () => {},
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
