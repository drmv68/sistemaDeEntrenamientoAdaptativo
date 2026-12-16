import { it, expect, vi, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { setAccount } from '@/lib/apiClient';
import { matchLogin, namePattern } from '@/lib/login';
import { calendarEventId } from '@/lib/googleCalendar';
import { enqueue, flush, reviewCount, exportQueue, clearReviewed, pendingCount } from '@/lib/offlineQueue';
import { AdaptiveEngine, epley } from '@/engines';
import { prescribedEffort } from '@/engines/progression';
import type { SetLog, PlanItem } from '@/types/contracts';
vi.mock('server-only', () => ({}));
const session = vi.hoisted(() => ({ id: 'u' }));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  readSession: async () => ({ sub: session.id }),
}));
import { POST } from '@/app/api/admin/bcrypt/route';
import { planService } from '@/services/planService';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setAccount('');
});

it('identifica tildes, espacios, homónimos y rechaza una clave ambigua', async () => {
  const user = { id: '1', name: ' Sofía   Díaz ', sex: 'F' as const, pass_hash: await bcrypt.hash('a', 4) };
  const user2 = { ...user, id: '2', name: 'Sofia Pérez', pass_hash: await bcrypt.hash('b', 4) };
  expect(namePattern('  Sofía   DÍAZ  ')).toBe(namePattern('sofia diaz'));
  expect(namePattern('.*')).toBeNull();
  expect(await matchLogin('sofia diaz', 'a', [user])).toEqual(user);
  expect(await matchLogin('Sofía', 'b', [user, user2])).toEqual(user2);
  expect(await matchLogin('sofia', 'a', [user, { ...user2, pass_hash: user.pass_hash }])).toBeNull();
});
it('solo admin recibe sal bcrypt, sin credenciales en la petición', async () => {
  vi.stubEnv('GYM_ADMIN_IDS', 'admin');
  const req = new Request('https://example.org/api/admin/bcrypt', { method: 'POST' });
  expect((await POST(req)).status).toBe(403);
  await expect(planService.archive('u', 'abc', true)).rejects.toMatchObject({ status: 403 });
  session.id = 'admin';
  const response = await POST(req);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const salt = (await response.json()).data.salt;
  expect(bcrypt.getRounds(salt)).toBe(12);
  expect(salt).toHaveLength(29);
});
it('Google mantiene turno y cuenta en la clave y separa fechas', async () => {
  const id = await calendarEventId('A', '2026-12-14', 'turno');
  expect(id).toEqual(await calendarEventId('A', '2026-12-14', 'turno'));
  expect(id).not.toEqual(await calendarEventId('A', '2026-12-15', 'turno'));
  expect(id).not.toEqual(await calendarEventId('B', '2026-12-14', 'turno'));
});
function queue(status: number) {
  const values: Record<string, string> = {};
  const replace = vi.fn();
  vi.stubGlobal('window', {
    location: { replace },
    localStorage: Object.assign(values, {
      setItem: (k: string, v: string) => {
        values[k] = v;
      },
      getItem: (k: string) => values[k],
      removeItem: (k: string) => {
        delete values[k];
      },
    }),
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ok: false, error: { code: 'test', message: 'Prueba' } }, { status }),
    )
    .mockImplementation(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', request);
  setAccount('A');
  for (const id of ['a', 'b']) enqueue({ id, url: '/api/session', method: 'PATCH', body: { id } });
  return { replace, request };
}
it.each([400, 403, 404, 409])('aísla %i y envía el siguiente sin mezclar cuentas', async (status) => {
  queue(status);
  expect(await flush()).toMatchObject({ sent: 1, remaining: 0, reviewed: 1 });
  expect(exportQueue()).toMatchObject([{ item: { id: 'a' } }]);
  setAccount('B');
  expect(reviewCount()).toBe(0);
});
it.each([401, 500, 503])('conserva los originales en %i y reintenta en orden', async (status) => {
  const { replace, request } = queue(status);
  expect(await flush()).toMatchObject({ sent: 0, remaining: 2 });
  expect(request).toHaveBeenCalledTimes(1);
  expect(replace).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  expect(await flush()).toMatchObject({ sent: 2, remaining: 0 });
});
const item = { ex_id: 'press', rep_min: 8, rep_max: 12, rir: 2, sets: 2, technique: 'normal' } as PlanItem;
const set = {
  ex_id: 'press',
  set_idx: 1,
  kg: 100,
  reps: 8,
  rir: 0,
  pain: 0,
  tech: 4,
  effort_reported: false,
} as SetLog;
const ctx = { is_deload: false, step_kg: 2.5, substitutes: [] };
it('no equipara RIR omitido y explícito, con Epley y ocho repeticiones', () => {
  const implied = prescribedEffort(set, 2),
    explicit = prescribedEffort({ ...set, effort_reported: true }, 2);
  const engine = new AdaptiveEngine({ today: '2026-12-14' });
  expect(epley(100, 8, explicit.rir) / epley(100, 8, implied.rir)).toBeCloseTo(0.95);
  const before = engine.updateMemory(undefined, [implied]);
  expect(engine.updateMemory(before, [implied])?.drops_in_row).toBe(0);
  expect(engine.updateMemory(before, [explicit])?.drops_in_row).toBe(1);
});
it('sube con RIR previsto, respeta nivel, muestras, técnica, series y dolor', () => {
  const engine = new AdaptiveEngine({ today: '2026-12-14', level: 'avanzado' });
  const top = { ...prescribedEffort(set, 2), reps: 12 };
  const mem = engine.updateMemory(undefined, [top, { ...top, set_idx: 2 }], undefined, 2)!;
  expect(engine.predict(item, mem, 100, ctx)).toMatchObject({ kg: 102.5, action: 'up', sets: 2 });
  const history = {
    ...mem,
    samples: Array.from({ length: 6 }, (_, i) => ({ date: '2026-12-0' + (i + 1), e1rm: 140 })),
  };
  expect(engine.predict(item, history, 100, ctx)).toMatchObject({
    kg: 105,
    sets: 2,
    evidence: { hits: 6, total: 6 },
  });
  expect(
    new AdaptiveEngine({ today: '2026-12-14', level: 'novato' }).predict(item, history, 100, ctx).kg,
  ).toBe(102.5);
  for (const override of [
    { last_rir: 0, effort_reported: true },
    { last_pain: 2 },
    { last_pain: 3 },
    { last_tech: 3 },
    { last_complete: false },
    { last_reps: [11, 12] },
  ])
    expect(engine.predict(item, { ...mem, ...override }, 100, ctx).action).not.toBe('up');
});

it('limpieza manual preserva los pendientes, las demás cuentas y los cambios de otra pestaña', async () => {
  queue(409);
  await flush();
  const storage = window.localStorage;
  const [key] = Object.keys(storage).filter((k) => k.startsWith('gym.review:'));
  const other = key!.replace(':A:', ':AB:');
  storage.setItem(other, storage.getItem(key!)!);
  enqueue({ id: 'pendiente', url: '/api/session', method: 'PATCH', body: {} });
  expect(exportQueue(true)).toMatchObject([{ item: { id: 'a' } }]);
  await clearReviewed(() => false);
  expect(reviewCount()).toBe(1);
  await clearReviewed((count) => {
    expect(count).toBe(1);
    storage.setItem(key! + '-nuevo', '{}');
    return true;
  });
  expect(storage.getItem(key!)).toBeFalsy();
  expect(reviewCount()).toBe(1);
  await clearReviewed(() => true);
  expect(reviewCount()).toBe(0);
  expect(pendingCount()).toBe(1);
  setAccount('AB');
  expect(reviewCount()).toBe(1);
  await clearReviewed(() => {
    setAccount('A');
    return true;
  });
  setAccount('AB');
  expect(reviewCount()).toBe(1);
});

import { discardNotice, nextNotice } from '@/lib/offlineQueue';
it('informa la causa y descarta solo el aviso seleccionado para la cuenta', async () => {
  queue(409);
  await flush();
  const n = nextNotice()!;
  expect(n.message).toContain('Prueba');
  window.localStorage.setItem(n.key + '2', n.raw!);
  setAccount('AB');
  discardNotice(n);
  setAccount('A');
  expect(reviewCount()).toBe(2);
  discardNotice(n);
  expect(reviewCount()).toBe(1);
});

it('reintenta PATCH del reloj sin habilitar rutas parecidas ni otros métodos', async () => {
  const { request } = queue(503);
  enqueue({ id: 'W', url: '/api/watch', method: 'PATCH', body: { action: 'set' } });
  enqueue({ id: 'P', url: '/api/watch', method: 'POST', body: {} });
  enqueue({ id: 'X', url: '/api/watch/abc', method: 'PATCH', body: {} });
  expect(await flush()).toMatchObject({ sent: 0, retry: true });
  expect(await flush()).toMatchObject({ sent: 3, reviewed: 2, remaining: 0 });
  expect(request.mock.calls.at(-1)?.[0]).toBe('/api/watch');
  expect(request.mock.calls.at(-1)?.[1].headers.get('x-gym-account')).toBe('A');
});
