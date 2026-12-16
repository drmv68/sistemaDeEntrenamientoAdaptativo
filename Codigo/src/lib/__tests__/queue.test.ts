import { it, expect, vi, afterEach } from 'vitest';
import { enqueue, pendingCount, flush, enqueueWatch, onWatchReceipt, reviewCount } from '@/lib/offlineQueue';
import { setAccount } from '@/lib/apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccount('');
});
it('conserva pendientes tras un fallo y los aísla por cuenta', async () => {
  const storage: Record<string, string> = {};
  vi.stubGlobal('window', {
    localStorage: Object.assign(storage, {
      setItem: (k: string, v: string) => {
        storage[k] = v;
      },
      getItem: (k: string) => storage[k],
      removeItem: (k: string) => {
        delete storage[k];
      },
    }),
  });
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: false, error: { message: 'Sin acceso' } }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal('fetch', request);
  setAccount('A');
  enqueue({ id: 'a', url: '/api/session', body: { action: 'close' }, method: 'PATCH' });
  expect((await flush()).remaining).toBe(1);
  setAccount('B');
  expect(pendingCount()).toBe(0);
  setAccount('A');
  expect((await flush()).sent).toBe(1);
  expect(pendingCount()).toBe(0);
});

it('recupera el evento nativo tras desconexión, exige recibo exacto y bloquea un cierre incompleto', async () => {
  const data: Record<string, string> = {};
  vi.stubGlobal('window', {
    localStorage: Object.assign(data, {
      getItem: (k: string) => data[k],
      setItem: (k: string, v: string) => {
        data[k] = v;
      },
      removeItem: (k: string) => {
        delete data[k];
      },
    }),
  });
  const scope = {
    device_id: 'd',
    session_id: JSON.stringify(['A', 'run', '2026-12-14', 'am']),
    date: '2026-12-14',
    run_id: 'run',
    day_key: 'am',
    recorded_at: '2026-12-14T15:30:00Z',
    revision: 1,
  };
  const event = { ...scope, type: 'undo' as const, id: 'one', event_id: 'x' };
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ ok: true, data: {} }))
    .mockResolvedValueOnce(Response.json({ ok: true, data: event }))
    .mockResolvedValueOnce(
      Response.json({ ok: false, error: { code: 'stale', message: 'Otro cambio' } }, { status: 409 }),
    );
  vi.stubGlobal('fetch', request);
  setAccount('A');
  const fn = vi.fn(),
    stop = onWatchReceipt(fn);
  expect(enqueueWatch([event, event], 'A')).toBe(1);
  expect((await flush()).remaining).toBe(1);
  expect((await flush()).remaining).toBe(1);
  expect(fn).not.toHaveBeenCalled();
  expect((await flush()).remaining).toBe(0);
  expect(fn).toHaveBeenCalledWith(expect.objectContaining({ ok: true, event_id: 'x' }));
  enqueueWatch(
    [
      { ...event, event_id: 'y' },
      { ...scope, type: 'close', event_id: 'z' },
    ],
    'A',
  );
  await flush();
  expect(reviewCount()).toBe(2);
  expect(request).toHaveBeenCalledTimes(4);
  stop();
});
