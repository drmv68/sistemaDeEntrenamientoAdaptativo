import 'server-only';
import { sameMovement } from '@/lib/exerciseDemo';
import { CACHE_TTL_S } from '@/config/constants';

const EXT_TIMEOUT_MS = 4000;

async function fetchJson<T>(url: string, revalidateS: number): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXT_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      next: { revalidate: revalidateS },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface NagerHoliday {
  date: string;
  localName?: string;
  name?: string;
}

export async function getHolidays(country = 'CO', year = new Date().getFullYear()): Promise<NagerHoliday[]> {
  const data = await fetchJson<NagerHoliday[]>(
    `https://date.nager.at/api/v3/PublicHolidays/${year}/${encodeURIComponent(country)}`,
    CACHE_TTL_S.holidays,
  );
  return Array.isArray(data) ? data : [];
}

export async function getHolidayForDate(dateIso: string, country = 'CO'): Promise<string | null> {
  const year = Number(dateIso.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  const list = await getHolidays(country, year);
  const found = list.find((h) => h.date === dateIso);
  return found ? (found.localName ?? found.name ?? 'Festivo') : null;
}

export interface ExerciseMedia {
  name: string;
  gifUrl: string;
}

function safeMediaUrl(input:string) {
  try {
    const url=new URL(input);
    return ['https://static.exercisedb.dev','https://exercisedb-api.vercel.app',
      'https://static.exercisedb.io','https://v2.exercisedb.io'].includes(url.origin)
      && url.protocol==='https:' && !url.username && !url.password;
  } catch { return false; }
}

export async function getExerciseMedia(query: string): Promise<ExerciseMedia | null> {
  const q = query.trim();
  if (!q) return null;
  const data = await fetchJson<{ data?: { name?: string; gifUrl?: string }[] }>(
    `https://exercisedb-api.vercel.app/api/v1/exercises/search?q=${encodeURIComponent(q)}&limit=8`,
    CACHE_TTL_S.media,
  );
  if (!Array.isArray(data?.data)) return null;
  for (const row of data.data.slice(0,8)) {
    if (typeof row?.name !== 'string' || typeof row.gifUrl !== 'string' ||
        !sameMovement(q,row.name) || !safeMediaUrl(row.gifUrl)) continue;
    return {name:row.name,gifUrl:row.gifUrl};
  }
  return null;
}

export const externalService = {
  getHolidays,
  getHolidayForDate,
  getExerciseMedia,
};

// Consultar únicamente términos del catálogo, sin perfil, cargas ni identificadores de usuario.
export async function wgerGuide(term: string) {
  const name = term.trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const translations = await fetchJson<{ results: { name: string; exercise: number }[] }>(
    'https://wger.de/api/v2/exercise-translation/?language=2&limit=1&name=' + encodeURIComponent(name),
    CACHE_TTL_S.media,
  );
  const row = translations?.results?.[0];
  if (!row || row.name.toLowerCase() !== name.toLowerCase() || !Number.isInteger(row.exercise)) return null;
  return { name: row.name, url: 'https://wger.de/en/exercise/' + row.exercise + '/view/' };
}

// El navegador nunca recibe la dirección externa. No aceptar URLs del cliente.
export async function exerciseGif(query: string) {
  const media = await getExerciseMedia(query);
  if (!media) return null;
  try {
    const url = new URL(media.gifUrl);
    const response = await fetch(url, { redirect:'error', signal:AbortSignal.timeout(4000),
      cache:'no-store' });
    const max = 3 * 1024 * 1024;
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/gif'
        || Number(response.headers.get('content-length')) > max || !response.body) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    while (true) {
      const { value,done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) { await reader.cancel(); return null; }
      chunks.push(value.slice());
    }
    const gif = new Blob(chunks,{type:'image/gif'});
    return /^GIF8[79]a$/.test(await gif.slice(0,6).text()) ? gif : null;
  } catch { return null; }
}
