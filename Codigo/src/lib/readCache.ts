import { CACHE_PREFIX } from '@/config/constants';
import { todayBogota } from './calendar';

const BUDGET = 1024 * 1024;
const MAX_AGE = 7 * 86400000;
let swept = false;

// Solo las respuestas reconstruibles compiten por este presupuesto.
// Nunca incluir escrituras pendientes, avisos ni preferencias.
export function trimReads(storage: Storage, reserve = 0, emergency = false) {
  const now = Date.now();
  const today = todayBogota();
  const rows = [];
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(CACHE_PREFIX)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    let entry;
    try {
      entry = JSON.parse(raw);
    } catch {
      storage.removeItem(key);
      continue;
    }
    const session = key.includes(':/api/session');
    const current = session && (entry?.value ?? entry)?.date === today;
    const saved = Number.isFinite(entry?.savedAt) ? entry.savedAt : 0;
    if (emergency || (session ? !current : now - saved > MAX_AGE)) {
      storage.removeItem(key);
      continue;
    }
    rows.push({ key, saved, current, bytes: 2 * (key.length + raw.length) });
  }
  rows.sort((a, b) => Number(b.current) - Number(a.current) || b.saved - a.saved);
  let bytes = reserve;
  for (const row of rows) {
    if (bytes + row.bytes > BUDGET) storage.removeItem(row.key);
    else bytes += row.bytes;
  }
}

export function startReadCache() {
  if (swept) return;
  try {
    trimReads(window.localStorage);
    swept = true;
  } catch {
    /* Navegación privada. */
  }
}

export function saveRead(key: string, raw: string) {
  const bytes = 2 * (key.length + raw.length);
  const storage = window.localStorage;
  if (bytes > BUDGET) {
    storage.removeItem(key);
    return;
  }
  try {
    storage.setItem(key, raw);
  } catch {
    trimReads(storage, bytes);
    storage.setItem(key, raw);
  }
  trimReads(storage);
}

export function savePending(key: string, raw: string) {
  const storage = window.localStorage;
  try {
    storage.setItem(key, raw);
  } catch (err) {
    if (!(err instanceof Error) || err.name !== 'QuotaExceededError') throw err;
    trimReads(storage, 0, true);
    storage.setItem(key, raw);
  }
}
