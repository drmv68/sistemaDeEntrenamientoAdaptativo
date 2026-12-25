import { beforeEach, expect, it, vi } from 'vitest';
import { emptyUserState } from '@/types/contracts';
import { GET, POST } from './route';

const mock = vi.hoisted(() => ({ getPublic: vi.fn(), saveState: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({ readSession: async () => ({ sub: 'demo' }) }));
vi.mock('@/services/userRepo', () => ({ userRepo: mock }));

const req = (status: string) =>
  new Request('https://example.org/api/tutorial', {
    method: 'POST',
    body: JSON.stringify({ status, active_plan_id: 'other' }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mock.getPublic.mockResolvedValue({ state_obj: emptyUserState() });
});
it('identifica una cuenta nueva sin divulgar su memoria', async () => {
  expect((await (await GET(req(''))).json()).data).toEqual({ plan: false, experienced: false });
});
it.each(['done', 'skipped'])('solo guarda la preferencia %s', async (status) => {
  const state = { ...emptyUserState(), revision: 'original', active_plan_id: 'real' };
  mock.getPublic.mockResolvedValue({ state_obj: state });
  expect((await POST(req(status))).status).toBe(200);
  expect(mock.saveState).toHaveBeenCalledWith('demo', { ...state, tutorial_v1: status });
});
it('rechaza estados inválidos sin escribir', async () => {
  expect((await POST(req('invalid'))).status).toBe(400);
  expect(mock.saveState).not.toHaveBeenCalled();
});
it('repetir la guía no reescribe la cuenta', async () => {
  mock.getPublic.mockResolvedValue({ state_obj: { ...emptyUserState(), tutorial_v1: 'done' } });
  await POST(req('skipped'));
  expect(mock.saveState).not.toHaveBeenCalled();
});

it('contextualiza la guía sin exponer el plan, las medidas ni la identidad familiar', async () => {
  mock.getPublic.mockResolvedValue({ weight_kg: 70, state_obj: {
    ...emptyUserState(), active_plan_id: 'private', active_goal: 'strength',
    home_equipment: 'none', family_profile_id: 'demo',
  }});
  expect((await (await GET(req(''))).json()).data).toEqual({
    home: true, plan: true, goal: 'strength', experienced: false,
  });
  expect(mock.saveState).not.toHaveBeenCalled();
});
