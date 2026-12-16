import { readPref, writePref } from '@/lib/clientPrefs';
type Day = { date: string; doneKeys: string[] };
const keyFor = (id: string) => 'gym.warmup.today:' + id;

export function warmupDay(id: string, date: string): Day {
  const empty = { date, doneKeys: [] as string[] };
  if (!id) return empty;
  try {
    const saved = readPref<Day>(keyFor(id));
    if (saved) {
      const parsed = saved;
      return parsed?.date === date && Array.isArray(parsed.doneKeys) ? parsed : empty;
    }
    // Migración única por cuenta. No se tocan configuraciones ni otras cuentas.
    const prefix = 'gym.warmup.day:' + id + ':';
    const old = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
    const today = prefix + date + ':';
    const doneKeys = old
      .filter((k) => k.startsWith(today) && localStorage.getItem(k) === '1')
      .map((k) => k.slice(today.length));
    if (!writePref(keyFor(id), { date, doneKeys })) return { date, doneKeys };
    for (const key of old) localStorage.removeItem(key);
    return { date, doneKeys };
  } catch {
    return empty;
  }
}

export function dismissWarmup(id: string, date: string, turn: string) {
  const day = warmupDay(id, date);
  if (id && !day.doneKeys.includes(turn)) {
    day.doneKeys.push(turn);
    writePref(keyFor(id), day);
  }
}
