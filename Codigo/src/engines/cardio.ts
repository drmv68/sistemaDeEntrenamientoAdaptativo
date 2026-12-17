import type { SetLog, SessionLog } from '@/types/contracts';
import { validPain, validTech, validateTrainingEvidence } from './evidence';
import { SET_SECONDS } from './pacing';

export type PulseSample = { at: number; bpm: number };
export type Recovery = { end: number; s30?: number; s60?: number; s90?: number };
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2,
  );
};

// Ventanas cortas con muestras distintas. Nunca interpolar huecos ni reenviar el pulso anterior.
export function recoveryWindows(endAt: number, readings: readonly PulseSample[]): Recovery | undefined {
  function at(sec: number) {
    const points = new Map<number, number>();
    for (const { at, bpm } of readings) {
      const dt = at - endAt - sec * 1000;
      if (dt < -4000 || dt > (sec ? 4000 : 0) || bpm < 30 || bpm > 240 || !Number.isInteger(bpm)) continue;
      points.set(Math.floor(at / 1000), bpm);
    }
    if (points.size < 3) return;
    const values = [...points.values()];
    if (Math.max(...values) - Math.min(...values) > 25) return;
    return median(values);
  }
  const end = at(0),
    s30 = at(30),
    s60 = at(60),
    s90 = at(90);
  if (!end || !(s30 || s60 || s90)) return;
  return { end, s30, s60, s90 };
}

// Agrupar por día evita dar más peso a una sesión larga. Las diferencias con
// la referencia personal son descriptivas y no modifican e1RM, series ni kilos.
export function cardiacInsights(logs: readonly SessionLog[]) {
  type Row = { date: string; set: SetLog; hr: Recovery; rest?: number };
  const rows: Row[] = [];
  for (const log of logs) {
    if (!log.closed_at || log.log_obj.pending_close || log.log_obj.retroactive || log.log_obj.deload)
      continue;
    const sets = [...log.log_obj.sets].sort((a, b) => Date.parse(a.done_at) - Date.parse(b.done_at));
    sets.forEach((set, i) => {
      if (
        !set.recovery ||
        !set.confirmed ||
        !validateTrainingEvidence(set) ||
        (validPain(set.pain) && set.pain >= 2) ||
        (validTech(set.tech) && set.tech < 4)
      )
        return;
      const next = sets[i + 1],
        rest = next ? (Date.parse(next.done_at) - Date.parse(set.done_at)) / 1000 - SET_SECONDS : undefined;
      const hr = { ...set.recovery };
      for (const [key, s] of [
        ['s30', 30],
        ['s60', 60],
        ['s90', 90],
      ] as const) {
        if (rest !== undefined && rest < s + 4) delete hr[key];
      }
      if (hr.s30 || hr.s60 || hr.s90)
        rows.push({
          date: log.session_date,
          set,
          hr,
          rest: rest && next?.ex_id === set.ex_id && rest >= 30 && rest <= 300 ? rest : undefined,
        });
    });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.set.done_at) - Date.parse(a.set.done_at));
  const last = rows[0];
  if (!last) return;
  const same = rows.filter(
    (r) =>
      r.set.ex_id === last.set.ex_id &&
      Math.abs(r.set.kg - last.set.kg) <= last.set.kg * 0.05 &&
      Math.abs(r.set.reps - last.set.reps) <= 1,
  );
  const daily = new Map<string, number[]>();
  for (const r of same)
    if (r.hr.s60 !== undefined) {
      const diff = r.hr.end - r.hr.s60;
      if (diff < -20 || diff > 100) continue;
      daily.set(r.date, [...(daily.get(r.date) ?? []), diff]);
    }
  const trend = [...daily.values()].map(median);
  const history = trend.slice(2);
  const comparable = history.length >= 3 && daily.has(last.date);
  const baseline = comparable ? median(history) : undefined;
  const margin =
    baseline !== undefined ? Math.max(5, 2 * median(history.map((v) => Math.abs(v - baseline)))) : undefined;
  const slower =
    baseline !== undefined && margin !== undefined && trend.slice(0, 2).every((v) => v < baseline - margin);
  const rests = same.flatMap((r) => (r.rest ? [r.rest] : []));
  const typical = rests.length >= 5 && daily.size >= 3 ? median(rests) : undefined;
  return {
    exercise: last.set.ex_id,
    date: last.date,
    series: same.length,
    days: daily.size,
    latest: last.hr,
    baseline,
    margin,
    slower,
    rest:
      typical !== undefined
        ? { seconds: typical, margin: Math.max(5, median(rests.map((r) => Math.abs(r - typical)))) }
        : undefined,
  };
}
