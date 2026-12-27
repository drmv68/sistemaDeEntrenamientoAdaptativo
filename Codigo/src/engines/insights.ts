import { trendInterval } from './trendInterval';
import { coveredTurns, type Visit } from './adherence';
import type { ExerciseMemory, SessionLog } from '@/types/contracts';
import { SLOPE_WINDOW } from '@/config/constants';
import { clamp, mean, roundTo, linearSlope, weeksBetween } from './math';
import { intervalsByExercise, medianInterval } from './pacing';

type Samples = ExerciseMemory['samples'];
// Comparación retrospectiva, siempre entrenando con datos anteriores al punto evaluado.
export function diagnose(samples: Samples) {
  const ordered = samples.filter(s => !s.partial && !s.test)
    .filter((p) => Number.isFinite(p.e1rm) && p.e1rm > 0 && Number.isFinite(Date.parse(p.date)))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const s = [...new Map(ordered.map(p => [p.date, p])).values()];
  // En cada corte se escoge el método con los errores ya conocidos. La marca nueva
  // se revela después de elegir. Así la selección también paga sus errores históricos.
  let absolute = 0, signed = 0, baseline = 0, line = 0, adjusted = 0;
  const residuals: number[] = [];
  function estimate(n:number) {
    const last = s[n-1]!;
    const window = s.slice(Math.max(0,n-SLOPE_WINDOW),n);
    const slope = linearSlope(window.map(p=>({x:weeksBetween(last.date,p.date),y:p.e1rm})));
    const rate = clamp(slope,-last.e1rm*0.05,last.e1rm*0.05);
    const correction = clamp(mean(residuals.slice(-3)),-last.e1rm*0.02,last.e1rm*0.02);
    const trend = n>=6 && Math.min(line,adjusted)<baseline;
    return { rate, correction, trend, correct:trend && adjusted<line };
  }
  for (let i=2;i<s.length;i++) {
    const last=s[i-1]!, current=s[i]!;
    const model=estimate(i);
    const straight=last.e1rm+model.rate*weeksBetween(last.date,current.date);
    const corrected=straight+model.correction;
    const predicted=model.trend ? (model.correct ? corrected : straight) : last.e1rm;
    const error=predicted-current.e1rm;
    signed+=error;
    absolute+=Math.abs(error);
    baseline+=Math.abs(last.e1rm-current.e1rm);
    line+=Math.abs(straight-current.e1rm);
    adjusted+=Math.abs(corrected-current.e1rm);
    residuals.push(current.e1rm-straight);
  }
  const comparisons = Math.max(0, s.length - 2);
  const best = s.length>=4 ? estimate(s.length) : null;
  const trend = best?.trend ?? false;
  const forecast = best && {
    anchor:s.at(-1)!.e1rm + (best.correct ? best.correction : 0),
    slope:best.trend ? best.rate : 0,
  };
  const mae = s.length<4 ? null : roundTo(absolute/comparisons,0.1);
  const baselineMae = mae===null ? null : roundTo(baseline/comparisons,0.1);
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
  const tail = s.slice(-4).map((p) => p.e1rm);
  const stable = tail.length === 4 && Math.max(...tail) <= Math.min(...tail) * 1.02;
  // Un límite superior negativo equivale al contraste unilateral del 90 %.
  const declining = !stable && days.length >= 4 && !!fit && fit.high < 0;
  const bias = mae === null ? null : roundTo(signed / comparisons, 0.1);
  const interval = fit && days.length >= 4 ? { n:days.length, slope:fit.slope, low:fit.low, high:fit.high } : undefined;
  return { interval, forecast, bias, comparisons, mae, baselineMae, confidence, stable, declining, trend, count: s.length };
}

export function trainingInsights(logs: SessionLog[], scheduled: number, covered?: number, earlier: Visit[] = []) {
  const done = logs.filter((l) => l.closed_at && !l.log_obj.pending_close && l.log_obj.sets.length);
  const visits = [...done, ...earlier];
  const shifts = ['am', 'pm'].map((key) => {
    const list = visits.filter((log) => log.day_key.endsWith('_' + key));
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
      ? Math.min(100, Math.round((100 * (covered ?? visits.flatMap(coveredTurns).length)) / scheduled))
      : null,
    shifts,
    tired: visits.slice(0, 5).filter((l) => l.status === 'tired').length,
    recent: Math.min(visits.length, 5),
    interval: medianInterval(intervals),
  };
}
