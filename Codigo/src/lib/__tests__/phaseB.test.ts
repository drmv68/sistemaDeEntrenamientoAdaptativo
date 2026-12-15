import { setAccount } from '@/lib/apiClient';
import { restAlertsEnabled, setRestAlerts } from '@/lib/restAlerts';
import { expect, it, vi, afterEach } from 'vitest';
import { shortChip } from '@/lib/workoutDisplay';
import { prepareTone, finishTone, releaseTone } from '@/lib/restSound';
afterEach(() => {
  releaseTone();
  vi.unstubAllGlobals();
});
it('abrevia etiquetas de progreso', () => {
  expect(shortChip('Press inclinado (máquina)')).toBe('Press inclinado');
  expect(shortChip('Extensión de tríceps por encima de la cabeza').length).toBeLessThanOrEqual(22);
});
it('prepara un contexto en el gesto y reproduce un tono de menos de medio segundo', () => {
  const stop = vi.fn(),
    start = vi.fn(),
    close = vi.fn(async () => {});
  class Context {
    state = 'running';
    currentTime = 3;
    close = close;
    createOscillator() {
      return { connect: vi.fn(), frequency: { setValueAtTime: vi.fn() }, start, stop };
    }
    createGain() {
      return {
        connect: vi.fn(),
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
      };
    }
  }
  vi.stubGlobal('window', { webkitAudioContext: Context });
  prepareTone();
  finishTone();
  releaseTone();
  expect(start).toHaveBeenCalledOnce();
  expect(stop.mock.calls[0]![0]).toBeLessThan(3.5);
  expect(close).toHaveBeenCalledOnce();
});
it('sin audio disponible no se interrumpe el descanso', () => {
  vi.stubGlobal('window', {});
  expect(() => {
    prepareTone();
    finishTone();
    releaseTone();
  }).not.toThrow();
});

it('solo marca avisos activos con permiso efectivo y preferencia de la cuenta', async () => {
  const data = new Map<string, string>();
  const permission = { permission: 'denied', requestPermission: async () => 'granted' };
  vi.stubGlobal('Notification', permission);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  setAccount('A');
  await expect(setRestAlerts(true)).rejects.toThrow();
  expect(restAlertsEnabled()).toBe(false);
  expect(data.size).toBe(0);
  permission.permission = 'granted';
  await setRestAlerts(true);
  expect(restAlertsEnabled()).toBe(true);
  setAccount('B');
  expect(restAlertsEnabled()).toBe(false);
  setAccount('A');
  permission.permission = 'denied';
  expect(restAlertsEnabled()).toBe(false);
  await setRestAlerts(false);
  expect(data.size).toBe(0);
  setAccount('');
});
