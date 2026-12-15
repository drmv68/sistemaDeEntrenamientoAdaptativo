import { TIMEZONE } from '@/config/constants';

export interface GeoPref {
  enabled: boolean;
  timeZone?: string;
  label?: string;
  lat?: number;
  lon?: number;
}

const geoKey = (accountId: string) => `gym.geo:${accountId}`;

export function firstName(fullName: string): string {
  const clean = fullName.trim().split(/\s+/)[0];
  return clean || 'Atleta';
}

export function hourInTimeZone(timeZone: string, now = new Date()): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hour12: false,
    }).format(now);
    const parsed = Number(formatted);
    return Number.isFinite(parsed) ? parsed % 24 : 12;
  } catch {
    return now.getHours();
  }
}

export function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Buenos días';
  if (hour >= 12 && hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export function readGeoPref(accountId: string): GeoPref {
  if (!accountId || typeof window === 'undefined') return { enabled: false };
  try {
    const raw = localStorage.getItem(geoKey(accountId));
    if (!raw) return { enabled: false };
    const parsed = JSON.parse(raw) as GeoPref;
    return parsed && typeof parsed.enabled === 'boolean' ? parsed : { enabled: false };
  } catch {
    return { enabled: false };
  }
}

export function saveGeoPref(accountId: string, pref: GeoPref): void {
  if (!accountId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(geoKey(accountId), JSON.stringify(pref));
  } catch {
    /* modo privado sin localStorage */
  }
}

export function clearGeoPref(accountId: string): void {
  if (!accountId || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(geoKey(accountId));
  } catch {
    /* modo privado */
  }
}

/**
 * Solicita permiso nativo de geolocalización una sola vez para adaptar el saludo
 * a la zona horaria y ciudad aproximada del dispositivo. Si el usuario niega o no
 * hay soporte, mantiene la hora de Bogotá sin interrumpir la app.
 */
export function requestLocationGreeting(accountId: string): Promise<GeoPref> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({ enabled: false });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || TIMEZONE;
        const city = tz.split('/').pop()?.replaceAll('_', ' ') ?? 'Tu zona';
        const pref: GeoPref = {
          enabled: true,
          timeZone: tz,
          label: city,
          lat: Number(pos.coords.latitude.toFixed(2)),
          lon: Number(pos.coords.longitude.toFixed(2)),
        };
        saveGeoPref(accountId, pref);
        resolve(pref);
      },
      () => {
        resolve({ enabled: false });
      },
      { timeout: 6000, maximumAge: 30 * 60_000 },
    );
  });
}

export function resolveGreeting(name: string, pref?: GeoPref, now = new Date()): {
  phrase: string;
  zoneLabel: string;
  personalized: boolean;
} {
  const tz = pref?.enabled && pref.timeZone ? pref.timeZone : TIMEZONE;
  const hour = hourInTimeZone(tz, now);
  return {
    phrase: `${greetingForHour(hour)}, ${firstName(name)}`,
    zoneLabel: pref?.enabled && pref.label ? pref.label : 'Bogotá',
    personalized: Boolean(pref?.enabled),
  };
}
