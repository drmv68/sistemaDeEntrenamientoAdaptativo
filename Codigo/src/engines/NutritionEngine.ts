import { NUTRITION } from '@/config/constants';
import type { PlanGoal, NutritionInsight } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { clamp, mean, roundTo, weeksBetween } from './math';

import { trendInterval } from './trendInterval';
import { todayBogota } from '@/lib/calendar';

export interface NutritionInput {
  today?: string;
  goal: PlanGoal;
  weight_kg: number;
  body_weights: readonly { date: string; kg: number }[];
  start_date?: string | null;
}

export class NutritionEngine extends BaseEngine<Record<string, never>, NutritionInput, NutritionInsight> {
  constructor() {
    super({});
  }

  compute({ today = todayBogota(), body_weights, start_date, goal, weight_kg }: NutritionInput): NutritionInsight {
    const daily = new Map<string,number>();
    for (const {date,kg} of body_weights) {
      if (date <= today && (!start_date || date >= start_date) && Number.isFinite(kg) && kg > 0)
        daily.set(date,kg);
    }
    if (!daily.size || !Number.isFinite(weight_kg) || weight_kg <= 0)
      return { weekly_avg: [], rate_kg_week: null, kcal_adjust: 0, message: 'Anota tu peso para empezar.' };
    const sorted = Array.from(daily, ([date,kg]) => ({date,kg})).sort((a,b)=>a.date.localeCompare(b.date));
    const anchor = start_date ?? sorted[0]!.date;

    const byWeek = new Map<number, number[]>();
    for (const w of sorted) {
      const week = Math.max(1, Math.floor(weeksBetween(anchor, w.date)) + 1);
      const list = byWeek.get(week) ?? [];
      list.push(w.kg);
      byWeek.set(week, list);
    }

    const points = [...byWeek.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([week, kgs]) => ({ week, avg: mean(kgs), weight: kgs.length }));
    const weekly_avg = points.map(({ week, avg }) => ({ week, kg: roundTo(avg, 0.1) }));

    const completed = points.filter(p => p.week <= Math.floor(weeksBetween(anchor,today)));
    const fit = trendInterval(completed.map(p=>({x:p.week,y:p.avg,weight:p.weight})));
    if (!fit || completed.length < NUTRITION.min_weeks) {
      return {
        weekly_avg,
        rate_kg_week: null,
        kcal_adjust: 0,
        message: 'Necesitamos pesajes en tres semanas completas para estimar tu tendencia.',
      };
    }

    const { slope } = fit;
    const [min, max] = NUTRITION.rates[goal];
    const pct = (100 * slope) / weight_kg;
    const rate = roundTo(slope, 0.01);
    const inRange = pct >= min - 1e-9 && pct <= max + 1e-9;
    const overlaps = fit.high*100/weight_kg >= min-1e-9 && fit.low*100/weight_kg <= max+1e-9;
    const targetKg = ((min + max) * weight_kg) / 200;
    const raw = (targetKg - slope) * NUTRITION.kcal_per_kg_week;
    const kcal_adjust = overlaps ? 0 : roundTo(clamp(raw, -NUTRITION.clamp, NUTRITION.clamp), NUTRITION.step);
    const trend = roundTo(pct, 0.01);
    const summary = 'Tendencia de ' + trend + ' % por semana. ';
    const message =
      summary +
      (inRange
        ? 'Dentro del rango de tu objetivo.'
        : kcal_adjust === 0
          ? 'Aún hay variación. Mantén tu alimentación y sigue registrando tu peso.'
          : 'Ajuste orientativo para tu objetivo de ' +
            (kcal_adjust > 0 ? '+' : '') +
            kcal_adjust +
            ' kcal al día.');
    return {
      weekly_avg,
      rapidLoss: goal === 'cut' && !overlaps && pct < min - 1e-9,
      rate_kg_week: rate,
      rate_pct_week: trend,
      kcal_adjust,
      message,
    };
  }
}
