import { REMINDER_LEAD_MS, TURN_HOURS, turnHour } from '@/config/constants';
import { todayBogota } from './calendar';
import { account, api } from './apiClient';
import { pendingCount } from './offlineQueue';

type Day = { date: string; turns: { key: string; started: boolean; exercises: string[] }[] };
export const changeEvent = 'gym-training-alerts';
const setting = (id: string) => 'gym.training:' + id;

export function enabled(id: string) {
  try {
    return Boolean(id && localStorage.getItem(setting(id)));
  } catch {
    return false;
  }
}

export async function toggleTraining(id: string) {
  if (!id || id !== account) throw Error();
  if (enabled(id)) localStorage.removeItem(setting(id));
  else {
    if (
      !('Notification' in window) ||
      (await Notification.requestPermission()) !== 'granted' ||
      account !== id
    )
      throw Error();
    localStorage.setItem(setting(id), '1');
  }
  window.dispatchEvent(new Event(changeEvent));
}

export async function notify(title: string, tag: string) {
  if (Notification.permission !== 'granted') return;
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration?.active) await registration.showNotification(title, { tag });
  else new Notification(title, { tag });
}

// En Bogotá los turnos se programan con el mismo horario que Google Calendar.
export function reminderSlot(now: number) {
  const date = todayBogota(new Date(now));
  const hours = TURN_HOURS.map((hour) => ({
    hour,
    start: Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00-05:00'),
  }));
  const next = hours.find((t) => t.start > now);
  const start = next?.start ?? hours[0]!.start + 86_400_000;
  const at = start - REMINDER_LEAD_MS;
  return { date, hour: next?.hour, start, due: now >= at, wake: now < at ? at : start };
}

export function pendingTurn(days: Day[], slot: ReturnType<typeof reminderSlot>) {
  return (
    slot.due &&
    days.some(
      (d) =>
        d.date === slot.date &&
        d.turns.some((t) => t.started === false && t.exercises.length > 0 && turnHour(t.key) === slot.hour),
    )
  );
}

export async function checkReminder(id: string, signal: AbortSignal) {
  const slot = reminderSlot(Date.now());
  const receipt = setting(id) + ':last';
  const allowed = () =>
    !signal.aborted &&
    slot.due &&
    account === id &&
    enabled(id) &&
    localStorage.getItem('gym.account') === id &&
    localStorage.getItem(receipt) !== String(slot.start) &&
    Notification.permission === 'granted' &&
    navigator.onLine &&
    !pendingCount() &&
    Date.now() < slot.start;
  const send = async () => {
    if (!allowed()) return;
    const agenda = await api<Day[]>('/api/plans?agenda', { signal, priority: 'low' });
    if (!agenda.ok || !allowed() || !pendingTurn(agenda.data, slot)) return;
    await notify('Entrenamiento de las ' + slot.hour + ':00 · Bogotá', 'turno-' + slot.start);
    localStorage.setItem(receipt, String(slot.start));
  };
  if (navigator.locks) await navigator.locks.request(receipt, send);
  else await send();
}

export function watchTraining(id: string) {
  let timer: number | undefined;
  const controller = new AbortController();
  const schedule = () => {
    window.clearTimeout(timer);
    if (!enabled(id)) return;
    const now = Date.now();
    const slot = reminderSlot(now);
    if (slot.due) void checkReminder(id, controller.signal).catch(() => {});
    timer = window.setTimeout(schedule, slot.wake - now);
  };
  const changed = (e: StorageEvent) => {
    if (e.key === setting(id)) schedule();
  };
  window.addEventListener(changeEvent, schedule);
  window.addEventListener('storage', changed);
  window.addEventListener('online', schedule);
  schedule();
  return () => {
    window.clearTimeout(timer);
    controller.abort();
    window.removeEventListener(changeEvent, schedule);
    window.removeEventListener('storage', changed);
    window.removeEventListener('online', schedule);
  };
}
