import 'server-only';
import { z } from 'zod';
import { recoveryWindows } from '@/engines/cardio';
import { SET_SECONDS } from '@/engines/pacing';
import { todayBogota } from '@/lib/calendar';
import { watchSessionId } from '@/lib/setSchema';
import { AppError } from '@/lib/http';
import { userRepo } from './userRepo';
import { turnId } from './watchV2';

const ts = z.iso.datetime({ offset: true });
const bpm = z.number().min(30).max(240).transform(Math.round);
const base = { sessionId: watchSessionId.optional() };
const list = z.array(z.object({ ts, bpm })).min(1).max(3000);
const schema = z.union([
  z.object({ ...base, samples: list }).strict(),
  z.object({ ...base, timestampsText: z.string().min(1), bpmText: z.string().min(1) }).strict(),
]);
function lines(text: string) {
  return text
    .trim()
    .split(/\r?\n/)
    .map((v) => v.trim());
}
export function parsePulse(raw: unknown) {
  const input = schema.parse(raw);
  if ('samples' in input) return input;
  const times = lines(input.timestampsText),
    values = lines(input.bpmText);
  if (
    times.length !== values.length ||
    times.length > 3000 ||
    times.some((t) => !t) ||
    values.some((v) => !/^\d+(?:[.,]\d+)?$/.test(v))
  )
    throw new AppError('mismatch', 'Envía una fecha y un pulso por cada línea.');
  return {
    sessionId: input.sessionId,
    samples: list.parse(times.map((ts, i) => ({ ts, bpm: Number(values[i]!.replace(',', '.')) }))),
  };
}

export async function savePulse(user: string, raw: unknown) {
  const { sessionId, samples } = parsePulse(raw);
  const points = samples.map(({ ts, bpm }) => ({ at: Date.parse(ts), bpm })).sort((a, b) => a.at - b.at);
  const first = points[0]!.at,
    last = points.at(-1)!.at;
  if (last - first > 86400000 || last > Date.now() + 60000)
    throw new AppError('time', 'Revisa las horas del entrenamiento.');
  const dates = sessionId
    ? [sessionId.slice(0, 10)]
    : [...new Set([todayBogota(new Date(first - 6 * 3600000)), todayBogota(new Date(first)), todayBogota(new Date(last))])];
  const logs = (await userRepo.getLogs(user, { dates })).filter(
    (l) =>
      !l.log_obj.retroactive &&
      !l.log_obj.pending_close &&
      (!sessionId || turnId(user, l.session_date, l.log_obj.run_id ?? l.plan_id, l.day_key) === sessionId),
  );
  if (sessionId && !logs.length) throw new AppError('missing', 'Turno no encontrado.', 404);
  let matched = 0,
    updated = 0;
  for (const log of logs) {
    let dirty = false;
    const sets = [...log.log_obj.sets].sort((a, b) => Date.parse(a.done_at) - Date.parse(b.done_at));
    for (const [i, set] of sets.entries()) {
      const end = Date.parse(set.done_at);
      if (!set.confirmed || !Number.isFinite(end) || end < first - 4000 || end > last) continue;
      const stop = sets[i + 1] ? Date.parse(sets[i + 1]!.done_at) - SET_SECONDS * 1000 : Infinity;
      const value = recoveryWindows(
        end,
        points.filter((p) => p.at >= end - 4000 && p.at < stop && p.at <= end + 94000),
      );
      if (!value) continue;
      matched++;
      const prev = set.recovery;
      const merged = {
        end: value.end,
        s30: value.s30 ?? prev?.s30,
        s60: value.s60 ?? prev?.s60,
        s90: value.s90 ?? prev?.s90,
      };
      if (
        prev &&
        prev.end === merged.end &&
        prev.s30 === merged.s30 &&
        prev.s60 === merged.s60 &&
        prev.s90 === merged.s90
      )
        continue;
      set.recovery = merged;
      dirty = true;
      updated++;
    }
    if (dirty) await userRepo.upsertLog(log);
  }
  return { status: 'ok', matched, updated };
}
