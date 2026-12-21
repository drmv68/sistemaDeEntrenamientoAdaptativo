import { it, expect, vi, afterEach } from 'vitest';
import { enqueue, pendingCount, flush } from '@/lib/offlineQueue';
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
