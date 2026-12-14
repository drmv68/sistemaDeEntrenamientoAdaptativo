import { afterEach, expect, it, vi } from 'vitest';
import { setAccount } from '@/lib/apiClient';
import {
  checkReminder,
  pendingTurn,
  reminderSlot,
  toggleTraining,
  watchTraining,
} from '@/lib/trainingAlerts';

const date = '2026-12-14';
const time = (local: string) => Date.parse(date + 'T' + local + ':00-05:00');
const days = [
  {
    date,
    turns: [
      { key: 'lun_am', started: false, exercises: ['Press'] },
      { key: 'lun_pm', started: true, exercises: ['Remo'] },
    ],
  },
];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setAccount('');
});

it('programa la siguiente ventana de Bogotá y descarta turnos pasados', () => {
  expect(reminderSlot(time('06:30')).wake).toBe(time('06:45'));
  expect(reminderSlot(time('06:45')).due).toBe(true);
  expect(reminderSlot(time('07:00')).wake).toBe(time('16:45'));
  expect(reminderSlot(time('17:00')).wake).toBe(time('06:45') + 86400000);
});

it('respeta horarios, jornadas movidas, descansos y turnos iniciados', () => {
  const am = reminderSlot(time('06:50'));
  expect(pendingTurn(days, am)).toBe(true);
  expect(pendingTurn(days, reminderSlot(time('16:45')))).toBe(false);
  expect(pendingTurn([{ ...days[0]!, date: '2026-12-15' }], am)).toBe(false);
  expect(pendingTurn([], am)).toBe(false);
  expect(pendingTurn(days, reminderSlot(time('07:00')))).toBe(false);
});

function browser() {
  vi.useFakeTimers();
  vi.setSystemTime(time('06:44'));
  const data = new Map([['gym.account', 'A']]);
  const localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  };
  const show = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockImplementation(async () => Response.json({ ok: true, data: days }));
  const Notification = { permission: 'granted', requestPermission: async () => 'granted' };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('Notification', Notification);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage, Notification, setTimeout, clearTimeout }),
  );
  vi.stubGlobal('navigator', {
    onLine: true,
    serviceWorker: { getRegistration: async () => ({ active: true, showNotification: show }) },
  });
  vi.stubGlobal('fetch', request);
  setAccount('A');
  return { request, show };
}

it('activa bajo demanda, consulta al llegar la hora y avisa una sola vez', async () => {
  const { request, show } = browser();
  const stop = watchTraining('A');
  expect(vi.getTimerCount()).toBe(0);
  await toggleTraining('A');
  expect(request).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60000);
  expect(show).toHaveBeenCalledTimes(1);
  await checkReminder('A', new AbortController().signal);
  expect(request).toHaveBeenCalledTimes(1);
  await toggleTraining('A');
  expect(vi.getTimerCount()).toBe(0);
  stop();
});

it('omite avisos si cambia la cuenta durante la comprobación o se pierde la conexión', async () => {
  const { request, show } = browser();
  await toggleTraining('A');
  vi.setSystemTime(time('06:50'));
  const signal = new AbortController().signal;
  const check = checkReminder('A', signal);
  setAccount('B');
  await check;
  expect(show).not.toHaveBeenCalled();
  setAccount('A');
  vi.stubGlobal('navigator', { onLine: false });
  await checkReminder('A', signal);
  expect(request).toHaveBeenCalledTimes(1);
});
