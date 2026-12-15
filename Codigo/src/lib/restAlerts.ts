import { account } from './apiClient';

const key = (id: string) => 'gym.alerts:' + id;

export function restAlertsEnabled() {
  try {
    return Boolean(
      account &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      localStorage.getItem(key(account)),
    );
  } catch {
    return false;
  }
}

export async function setRestAlerts(enable: boolean) {
  const owner = account;
  if (!owner) throw Error();
  if (!enable) {
    localStorage.removeItem(key(owner));
    return;
  }
  // Algunos navegadores devuelven un permiso temporal distinto del permiso efectivo.
  if (
    typeof Notification === 'undefined' ||
    (await Notification.requestPermission()) !== 'granted' ||
    Notification.permission !== 'granted' ||
    account !== owner
  )
    throw Error();
  localStorage.setItem(key(owner), '1');
}
