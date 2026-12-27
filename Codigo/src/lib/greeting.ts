import { zoneCountry } from './zoneCountry';
import { readPref, writePref } from '@/lib/clientPrefs';
import { TIMEZONE } from '@/config/constants';

export interface GeoPref {
  enabled: boolean;
  timeZone?: string;
  label?: string;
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

export function deviceZone(enabled: boolean): GeoPref {
  const zone = enabled ? Intl.DateTimeFormat().resolvedOptions().timeZone : TIMEZONE;
  const timeZone = !zone || zone === 'UTC' || zone === 'Etc/UTC' ? TIMEZONE : zone;
  return { enabled, timeZone, label: zoneCountry(timeZone) };
}

export function readGeoPref(accountId: string): GeoPref {
  const pref = readPref<GeoPref>(geoKey(accountId));
  return deviceZone(pref?.enabled !== false);
}

export function setDeviceZone(accountId: string, enabled: boolean) {
  return writePref(geoKey(accountId), { enabled });
}

export function resolveGreeting(
  name: string,
  pref?: GeoPref,
  now = new Date(),
): {
  phrase: string;
  zoneLabel: string;
  personalized: boolean;
} {
  const tz = pref?.enabled && pref.timeZone ? pref.timeZone : TIMEZONE;
  const hour = hourInTimeZone(tz, now);
  return {
    phrase: `${greetingForHour(hour)}, ${firstName(name)}`,
    zoneLabel: zoneCountry(tz),
    personalized: Boolean(pref?.enabled),
  };
}
