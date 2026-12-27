import { it, expect, vi, beforeEach } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { emptyUserState } from '@/types/contracts';
import { GET, POST } from '@/app/api/calibration/route';
vi.mock('server-only', () => ({}));
const mock = vi.hoisted(() => ({ save: vi.fn(), home: false }));
vi.mock('@/lib/auth', () => ({ readSession: async () => ({ sub: 'qa' }) }));
vi.mock('@/services/userRepo', () => ({
  userRepo: {
    getPublic: async () => ({
      weight_kg: 80,
      sex: 'M',
      level: 'intermedio',
      state_obj: { ...emptyUserState(), active_bodyweight: mock.home },
    }),
    getExercises: async () => CATALOG_BY_ID,
    saveState: mock.save,
  },
}));
const url = 'https://example.org/api/calibration';
const mark = { ex_id: 'press_inclinado_30', kg: 40, reps: 8 };
const post = (data: object, account = 'qa') =>
  POST(
    new Request(url, { method: 'POST', headers: { 'x-gym-account': account }, body: JSON.stringify(data) }),
  );
beforeEach(() => {
  mock.home = false;
  mock.save.mockClear();
});
it('estima desde tres datos y conserva el esfuerzo como desconocido', async () => {
  const response = await post(mark);
  expect((await response.json()).data.e1rm).toBe(52);
  expect(mock.save).toHaveBeenCalledOnce();
  expect(mock.save.mock.calls[0]![1].e1rm_map[mark.ex_id].shadow.measured).toBe(0);
});
it('rechaza otra cuenta, repeticiones inválidas y campos adicionales sin escribir', async () => {
  expect((await post(mark, 'otro')).status).toBe(409);
  expect((await post({ ...mark, reps: 2.5 })).status).toBe(400);
  expect((await post({ ...mark, rir: 0 })).status).toBe(400);
  expect(mock.save).not.toHaveBeenCalled();
});
it('separa el plan de casa incluso con acceso directo', async () => {
  mock.home = true;
  expect((await (await GET(new Request(url))).json()).data).toEqual([]);
  expect((await post(mark)).status).toBe(400);
  expect(mock.save).not.toHaveBeenCalled();
});
it('consultar las referencias no escribe memoria', async () => {
  const result = await GET(new Request(url));
  expect((await result.json()).data).toContainEqual(expect.objectContaining({ id: mark.ex_id }));
  expect(mock.save).not.toHaveBeenCalled();
});
