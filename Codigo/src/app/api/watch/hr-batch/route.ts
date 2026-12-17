import { z } from 'zod';
import { watchRoute, watchBody } from '@/lib/watchAuth';
import { watchSessionId } from '@/lib/setSchema';
import { AppError } from '@/lib/http';
import { todayBogota } from '@/lib/calendar';
import { userRepo } from '@/services/userRepo';
import { turnId } from '@/services/watchV2';
import { savePulse } from '@/services/watchRecovery';

const sessionId = z.preprocess(
  (value) => (value === null || (typeof value === 'string' && !value.trim()) ? undefined : value),
  watchSessionId.optional(),
);
const body = z.union([
  z.object({ sessionId, samples: z.array(z.unknown()).min(1).max(3000) }).strict(),
  z.object({ sessionId, timestampsText: z.string(), bpmText: z.string() }).strict(),
]);
const sample = z.object({
  ts: z
    .string()
    .trim()
    .pipe(z.iso.datetime({ offset: true })),
  bpm: z.preprocess((value) => {
    if (typeof value !== 'string') return value;
    const match = /^(\d+(?:[.,]\d+)?)\s*(?:lpm|bpm|latidos?\s*\/\s*min)?$/i.exec(value.trim());
    return match ? Number(match[1]!.replace(',', '.')) : value;
  }, z.number().min(30).max(240)),
});

function paired(timestamps: string, pulses: string) {
  // No compactar cada columna por separado. Una celda vacía nunca debe desplazar el pulso siguiente.
  const times = timestamps.split(/\r\n?|\n/),
    values = pulses.split(/\r\n?|\n/);
  while (times.length > values.length && !times.at(-1)?.trim()) times.pop();
  while (values.length > times.length && !values.at(-1)?.trim()) values.pop();
  if (times.length !== values.length || times.length > 3000)
    throw new AppError('mismatch', 'Envía una fecha y un pulso por cada línea.');
  return times.map((ts, i) => ({ ts, bpm: values[i] }));
}

async function recentTurn(user: string, now: number) {
  const cutoff = now - 6 * 3600000;
  const dates = [...new Set([todayBogota(new Date(cutoff)), todayBogota(new Date(now))])];
  const logs = await userRepo.getLogs(user, { dates });
  let newest = cutoff - 1,
    id: string | undefined;
  for (const log of logs) {
    if (log.log_obj.retroactive || log.log_obj.pending_close) continue;
    for (const set of log.log_obj.sets) {
      const at = Date.parse(set.done_at);
      if (!set.confirmed || !Number.isFinite(at) || at <= newest || at > now) continue;
      newest = at;
      id = turnId(user, log.session_date, log.log_obj.run_id ?? log.plan_id, log.day_key);
    }
  }
  return id;
}

export const POST = watchRoute(async (device, req) => {
  const input = body.parse(await watchBody(req, 256000));
  const rows = 'samples' in input ? input.samples : paired(input.timestampsText, input.bpmText);
  const now = Date.now();
  const samples = rows.flatMap((row) => {
    const result = sample.safeParse(row);
    return result.success && Date.parse(result.data.ts) <= now + 60000 ? [result.data] : [];
  });
  if (!samples.length) throw new AppError('empty', 'No hay muestras válidas de pulso.');
  const id = input.sessionId ?? (await recentTurn(device.user_id, now));
  if (!id) return { status: 'ok', matched: 0, updated: 0 };
  return savePulse(device.user_id, { sessionId: id, samples });
});
