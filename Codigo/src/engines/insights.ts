import { coveredTurns } from './adherence';
import type { ExerciseMemory, SessionLog } from '@/types/contracts';
import { EWMA_ALPHA, SLOPE_WINDOW } from '@/config/constants';
import { mean, roundTo, linearSlope, weeksBetween } from './math';
import { isStrength } from './units';

type Samples = ExerciseMemory['samples'];
function predict(series: Samples, date: string, trend: boolean) {
  const latest = series.at(-1)!;
  if (!trend) return latest.e1rm;
  const points = series
    .slice(-SLOPE_WINDOW)
    .map((s) => ({ x: weeksBetween(latest.date, s.date), y: s.e1rm }));
  const smoothed = series.reduce((a, b) => a * (1 - EWMA_ALPHA) + b.e1rm * EWMA_ALPHA, series[0]!.e1rm);
  return Math.max(0, smoothed + linearSlope(points) * weeksBetween(latest.date, date));
}

// Comparación retrospectiva, siempre entrenando con datos anteriores al punto evaluado.
export function diagnose(samples: Samples) {
  const s = samples
    .filter((p) => p.e1rm > 0)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const scores = (trend: boolean) =>
    s.slice(2).map((p, i) => Math.abs(p.e1rm - predict(s.slice(0, i + 2), p.date, trend)));
  const smooth = mean(scores(true)),
    constant = mean(scores(false));
  const trend = s.length >= 6 && smooth < constant;
  const mae = s.length < 4 ? null : roundTo(trend ? smooth : constant, 0.1);
  const relative = mae === null ? Infinity : mae / mean(s.map((p) => p.e1rm));
  const confidence =
    s.length < 4
      ? 'Sin base suficiente'
      : s.length >= 8 && relative < 0.05
        ? 'Alta'
        : relative < 0.12
          ? 'Media'
          : 'Baja';
  const tail = s.slice(-4).map((p) => p.e1rm);
  const stable = tail.length === 4 && Math.max(...tail) <= Math.min(...tail) * 1.02;
  const declining = !stable && tail.length >= 3 && tail.at(-1)! < tail.at(-2)! && tail.at(-2)! < tail.at(-3)!;
  return { mae, confidence, stable, declining, trend, count: s.length };
}

export function trainingInsights(logs: SessionLog[], scheduled: number, covered?: number) {
  const done = logs.filter((l) => l.closed_at && !l.log_obj.pending_close && l.log_obj.sets.length);
  const shifts = ['am', 'pm'].map((key) => {
    const list = done.filter((log) => log.day_key.endsWith('_' + key));
    return {
      turn: key.toUpperCase(),
      sessions: list.length,
      fire: list.filter((l) => l.status === 'fire').length,
    };
  });
  const intervals: number[] = [];
  for (const log of done) {
    if (log.log_obj.retroactive) continue;
    const series = log.log_obj.sets.slice().sort((a, b) => Date.parse(a.done_at) - Date.parse(b.done_at));
    series.forEach((s, i) => {
      const prev = series[i - 1];
      if (!prev || prev.ex_id !== s.ex_id || !isStrength(s.ex_id) || prev.kg !== s.kg || s.reps < prev.reps)
        return;
      const seconds = (Date.parse(s.done_at) - Date.parse(prev.done_at)) / 1000;
      if (seconds >= 30 && seconds <= 600) intervals.push(seconds);
    });
  }
  intervals.sort((a, b) => a - b);
  return {
    adherence: scheduled
      ? Math.min(100, Math.round((100 * (covered ?? done.flatMap(coveredTurns).length)) / scheduled))
      : null,
    shifts,
    tired: done.slice(0, 5).filter((l) => l.status === 'tired').length,
    recent: Math.min(done.length, 5),
    interval: intervals.length >= 5 ? Math.round(intervals[Math.floor(intervals.length / 2)]!) : null,
  };
}
