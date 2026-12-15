import { afterEach, expect, it, vi } from 'vitest';
import { dismissWarmup, warmupDay } from '@/lib/warmupStorage';
afterEach(() => vi.unstubAllGlobals());
it('migra solo la cuenta actual y conserva ambos turnos hasta cambiar el día', () => {
  const data: Record<string, string> = {
    'gym.warmup.day:A:2026-12-14:lun': '1',
    'gym.warmup.day:A:2026-12-15:am': '1',
    'gym.warmup.day:AB:2026-12-15:am': '1',
  };
  vi.stubGlobal(
    'localStorage',
    Object.assign(data, {
      getItem: (k: string) => data[k],
      setItem: (k: string, v: string) => (data[k] = v),
      removeItem: (k: string) => delete data[k],
    }),
  );
  dismissWarmup('A', '2026-12-15', 'pm');
  expect(warmupDay('A', '2026-12-15').doneKeys).toEqual(['am', 'pm']);
  expect(data['gym.warmup.day:AB:2026-12-15:am']).toBe('1');
  expect(data['gym.warmup.day:A:2026-12-14:lun']).toBeUndefined();
  dismissWarmup('A', '2026-12-16', 'am');
  expect(warmupDay('A', '2026-12-16').doneKeys).toEqual(['am']);
});
