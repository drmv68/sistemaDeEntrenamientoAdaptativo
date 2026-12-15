import { afterEach, expect, it, vi } from 'vitest';
import { emptyUserState, type UserPublic } from '@/types/contracts';
import { userRepo } from '@/services/userRepo';
import { PATCH, GET } from '@/app/api/progress/route';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({ readSession: async () => ({ sub: 'me' }) }));
const user: UserPublic = {
  id: 'me',
  name: 'Test',
  weight_kg: 60,
  height_cm: null,
  sex: 'F',
  level: 'novato',
  state_obj: { ...emptyUserState(), body_weights: [{ date: '2025-02-05', kg: 60 }] },
};
afterEach(() => vi.restoreAllMocks());
const patch = (body: object) =>
  PATCH(new Request('http://localhost/api/progress', { method: 'PATCH', body: JSON.stringify(body) }));
it('actualiza perfil e historial con una sola revisión y protege el último peso ante sincronización tardía', async () => {
  vi.spyOn(userRepo, 'getPublic').mockResolvedValue(user);
  const save = vi.spyOn(userRepo, 'saveState').mockResolvedValue();
  for (const body of [
    { height_cm: 119 },
    { height_cm: 231 },
    { body_kg: 301 },
    { id: 'tom', body_kg: 45 },
    { date: '2025-02-30', body_kg: 45 },
    {},
  ])
    expect((await patch(body)).status).toBe(400);
  expect(save).not.toHaveBeenCalled();
  expect((await patch({ height_cm: 165, body_kg: 58, date: '2025-02-01' })).status).toBe(200);
  expect(save).toHaveBeenCalledWith(
    'me',
    expect.objectContaining({
      body_weights: [
        { date: '2025-02-01', kg: 58 },
        { date: '2025-02-05', kg: 60 },
      ],
    }),
    { weight_kg: 60, height_cm: 165 },
  );
  await patch({ body_kg: 61, date: '2025-02-05' });
  expect(save.mock.calls[1]?.[1].body_weights).toEqual([{ date: '2025-02-05', kg: 61 }]);
  expect(save.mock.calls[1]?.[2]?.weight_kg).toBe(61);
});
it('CSV distingue el origen del RIR y el modo de sesión', async () => {
  const sample = { ex_id: 'remo', kg: 30, reps: 12, rir: 2, effort_reported: false };
  const logs = [{ merged: true, inferred_rir: 0.5 }, { retroactive: true }, { effort_reported: true }].map(
    (o) => ({ log_obj: { ...o, sets: [{ ...sample, ...o }] } }),
  );
  vi.spyOn(userRepo, 'getLogs').mockResolvedValue(
    logs as unknown as Awaited<ReturnType<typeof userRepo.getLogs>>,
  );
  const response = await GET(new Request('http://localhost/api/progress?export'));
  const csv = await response.text();
  for (const text of [
    '"0.5","inferido","unida"',
    '"2","objetivo","sin_celular"',
    '"2","declarado","en_vivo"',
  ])
    expect(csv).toContain(text);
});
