import { trendInterval } from './trendInterval';
import { coveredTurns } from './adherence';
import type { ExerciseMemory, SessionLog } from '@/types/contracts';
import { EWMA_ALPHA, SLOPE_WINDOW } from '@/config/constants';
import { mean, roundTo, linearSlope, weeksBetween } from './math';
import { intervalsByExercise, medianInterval } from './pacing';

type Samples = ExerciseMemory['samples'];
// Comparación retrospectiva, siempre entrenando con datos anteriores al punto evaluado.
export function diagnose(samples: Samples) {
  const ordered = samples.filter(s => !s.partial && !s.test)
    .filter((p) => Number.isFinite(p.e1rm) && p.e1rm > 0 && Number.isFinite(Date.parse(p.date)))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const s = [...new Map(ordered.map(p => [p.date, p])).values()];
  // Cada error se calcula antes de incorporar la observación actual.
  let ewma = s[0]?.e1rm ?? 0;
  let smooth = 0, constant = 0, trendBias = 0, lastBias = 0;
  for (let i=1;i<s.length;i++) {
    const p = s[i]!, last = s[i-1]!;
    if (i >= 2) {
      const points = s.slice(Math.max(0,i-SLOPE_WINDOW),i)
        .map(v=>({x:weeksBetween(last.date,v.date),y:v.e1rm}));
      const predicted = Math.max(0,ewma + linearSlope(points)*weeksBetween(last.date,p.date));
      trendBias += predicted - p.e1rm;
      lastBias += last.e1rm - p.e1rm;
      smooth += Math.abs(p.e1rm-predicted);
      constant += Math.abs(p.e1rm-last.e1rm);
    }
    ewma += EWMA_ALPHA*(p.e1rm-ewma);
  }
  smooth /= Math.max(1,s.length-2);
  constant /= Math.max(1,s.length-2);
  const trend = s.length >= 6 && smooth < constant;
  const mae = s.length < 4 ? null : roundTo(trend ? smooth : constant, 0.1);
  const relative = mae === null ? Infinity : mae / mean(s.map((p) => p.e1rm));
  const days = s.slice(-SLOPE_WINDOW);
  const fit = trendInterval(days.map(p=>({x:weeksBetween(days[0]!.date,p.date),y:p.e1rm,weight:1})));
  const uncertainty = fit ? fit.margin/mean(days.map(p=>p.e1rm)) : Infinity;
  const confidence =
    days.length < 4 || !fit
      ? 'Sin base suficiente'
      : s.length >= 8 && Math.max(relative,uncertainty) < 0.05
        ? 'Alta'
        : Math.max(relative,uncertainty) < 0.12
          ? 'Media'
          : 'Baja';
  const tail = ordered.slice(-4).map((p) => p.e1rm);
  const stable = tail.length === 4 && Math.max(...tail) <= Math.min(...tail) * 1.02;
  // Un límite superior negativo equivale al contraste unilateral del 90 %.
  const declining = !stable && days.length >= 4 && !!fit && fit.high < 0;
  const comparisons = Math.max(0, s.length - 2);
  const bias = mae === null ? null : roundTo((trend ? trendBias : lastBias) / comparisons, 0.1);
  const interval = fit && days.length >= 4 ? { n:days.length, slope:fit.slope, low:fit.low, high:fit.high } : undefined;
  return { interval, bias, comparisons, mae, confidence, stable, declining, trend, count: s.length };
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
    for (const list of intervalsByExercise(log.log_obj.sets).values()) intervals.push(...list);
  }
  return {
    adherence: scheduled
      ? Math.min(100, Math.round((100 * (covered ?? done.flatMap(coveredTurns).length)) / scheduled))
      : null,
    shifts,
    tired: done.slice(0, 5).filter((l) => l.status === 'tired').length,
    recent: Math.min(done.length, 5),
    interval: medianInterval(intervals),
  };
}
