import { afterEach, it, expect, vi } from 'vitest';
import { setAccount } from '../apiClient';
import { enqueue, exportQueue, flush, nextNotice, pendingCount } from '../offlineQueue';
import { trimReads } from '../readCache';

function install() {
  const data: Record<string, string> = {};
  const storage = Object.assign(data, {
    getItem: (k: string) => data[k] ?? null,
    removeItem: (k: string) => {
      delete data[k];
    },
    setItem: (k: string, v: string) => {
      if (
        Object.values(data)
          .filter((x) => typeof x === 'string')
          .join('').length +
          v.length >
        2500000
      )
        throw new DOMException('Full', 'QuotaExceededError');
      data[k] = v;
    },
  });
  vi.stubGlobal('window', { localStorage: storage });
  setAccount('a');
  return data;
}
afterEach(() => {
  setAccount('');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const queue = (id: string) =>
  enqueue({ id, method: 'PATCH', url: '/api/session', body: { action: id } });
it('una cuota agotada libera solo lecturas y reintenta sin borrar registros', () => {
  const data = install();
  queue('prior');
  data['gym.review:gym.queue:b:1'] = 'original';
  data['gym.cache.a:/api/progress'] = 'x'.repeat(2499900);
  queue('set');
  expect(pendingCount()).toBe(2);
  expect(data['gym.review:gym.queue:b:1']).toBe('original');
  expect(data['gym.cache.a:/api/progress']).toBeUndefined();
});
it('si no se puede liberar espacio, informa y conserva las escrituras', () => {
  const data = install();
  data['gym.queue:b:1'] = 'x'.repeat(2500000);
  expect(() => queue('set')).toThrow();
  expect(data['gym.queue:b:1']?.length).toBe(2500000);
});
it('orden monótono aunque retroceda la hora del teléfono', () => {
  install();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-03'));
  queue('set');
  vi.setSystemTime(new Date('2026-12-01'));
  queue('close');
  expect(exportQueue().map((x) => x.id)).toEqual(['set', 'close']);
});
it('retira lecturas antiguas y limita el tamaño de la caché', () => {
  const data = install();
  const now = Date.now();
  for (let i = 0; i < 3; i++)
    data['gym.cache.a:' + i] = JSON.stringify({ savedAt: now - i, value: 'a'.repeat(220000) });
  data['gym.cache.a:old'] = JSON.stringify({ savedAt: 1 });
  trimReads(window.localStorage);
  expect(Object.keys(data).filter((k) => k.startsWith('gym.cache'))).toEqual([
    'gym.cache.a:0',
    'gym.cache.a:1',
  ]);
});
it('un aviso antiguo conserva la copia hasta la decisión de la persona', async () => {
  install();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ ok: false, error: { code: 'stale', message: 'Cambio' } }, { status: 409 }),
    ),
  );
  queue('set');
  await flush();
  vi.setSystemTime(Date.now() + 31 * 86400000);
  expect(nextNotice()?.message).toContain('Guarda una copia');
  expect(exportQueue(true)).toHaveLength(1);
});
it('un conflicto de versión persistente no paraliza otros registros', async () => {
  install();
  const conflict = () =>
    Response.json(
      { ok: false, error: { code: 'conflict', message: 'Cambió la versión' } },
      { status: 409 },
    );
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(Response.json({ ok: true })),
  );
  queue('set');
  queue('checkin');
  expect((await flush()).retry).toBe(true);
  expect((await flush()).retry).toBe(true);
  expect(await flush()).toMatchObject({ sent: 1, reviewed: 1, remaining: 0 });
  expect(exportQueue(true)[0].item.id).toBe('set');
});
it('conserva para revisión el evento antiguo y sincroniza la corrección V2',async()=>{
  install();
  const request=vi.fn(async()=>Response.json({ok:true,data:{}}));
  vi.stubGlobal('fetch',request);
  enqueue({id:'v1',url:'/api/watch',method:'PATCH',body:{action:'event',event:{type:'set'}}});
  enqueue({id:'v2',url:'/api/watch',method:'PATCH',body:{action:'set'}});
  expect(await flush()).toMatchObject({sent:1,reviewed:1,remaining:0});
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(exportQueue(true))).toContain('v1');
});
