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

import { warmupFor, mergeWarmup } from '@/lib/warmup';
import { emptyUserState } from '@/types/contracts';
import { readPref, writePref } from '@/lib/clientPrefs';
it('distingue omitir y completar por ciclo, conserva solo la plantilla al día siguiente', () => {
  const u = emptyUserState(),
    date = '2026-12-15',
    items = [{ id: 'x', sets: 1, name: 'Movilidad' }];
  u.warmup = mergeWarmup(u, 'am', date, 'run', { items, state: 'skipped' });
  u.warmup = mergeWarmup(u, 'pm', date, 'run', { state: 'done' });
  expect(warmupFor(u.warmup, 'am', date, 'run').state).toBe('skipped');
  expect(warmupFor(u.warmup, 'pm', date, 'run').state).toBe('done');
  expect(warmupFor(u.warmup, 'am', date, 'other')).toEqual({ items });
  expect(warmupFor(u.warmup, 'am', '2026-12-16', 'run')).toEqual({ items });
});
it('lee preferencias antiguas y descarta versiones desconocidas', () => {
  let data = 'stack';
  vi.stubGlobal('localStorage', {
    getItem: () => data,
    setItem: (_: string, v: string) => {
      data = v;
    },
  });
  expect(readPref('k')).toBe('stack');
  writePref('k', 'auto');
  expect(readPref('k')).toBe('auto');
  data = '{"version":20,"value":123}';
  expect(readPref('k')).toBeNull();
});
