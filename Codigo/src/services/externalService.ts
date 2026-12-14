import 'server-only';
import { CACHE_TTL_S, DEFAULT_COORDS, HOT_TEMP_C } from '@/config/constants';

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

interface OpenMeteoResp {
  current?: { temperature_2m?: number };
}

export async function getWeather(
  lat: number = DEFAULT_COORDS.lat,
  lon: number = DEFAULT_COORDS.lon,
): Promise<{ temp_c: number; hot: boolean } | null> {
  const data = await fetchJson<OpenMeteoResp>(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m`,
    CACHE_TTL_S.weather,
  );
  const temp = data?.current?.temperature_2m;
  if (typeof temp !== 'number' || !Number.isFinite(temp)) return null;
  return { temp_c: Math.round(temp * 10) / 10, hot: temp >= HOT_TEMP_C };
}

export interface ExerciseMedia {
  name: string;
  gifUrl: string;
}

export async function getExerciseMedia(query: string): Promise<ExerciseMedia | null> {
  const q = query.trim();
  if (!q) return null;
  const data = await fetchJson<{ data?: { name?: string; gifUrl?: string }[] }>(
    `https://exercisedb-api.vercel.app/api/v1/exercises/search?q=${encodeURIComponent(q)}&limit=1`,
    CACHE_TTL_S.media,
  );
  const first = data?.data?.[0];
  if (!first?.gifUrl) return null;
  return { name: first.name ?? q, gifUrl: first.gifUrl };
}

export const externalService = {
  getHolidays,
  getHolidayForDate,
  getWeather,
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
