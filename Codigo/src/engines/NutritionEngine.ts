import { NUTRITION } from '@/config/constants';
import type { PlanGoal, NutritionInsight } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { clamp, linearSlope, mean, roundTo, weeksBetween } from './math';

export interface NutritionInput {
  goal: PlanGoal;
  weight_kg: number;
  body_weights: readonly { date: string; kg: number }[];
  start_date?: string | null;
}

export class NutritionEngine extends BaseEngine<Record<string, never>, NutritionInput, NutritionInsight> {
  constructor() {
    super({});
  }

  compute({ body_weights, start_date, goal, weight_kg }: NutritionInput): NutritionInsight {
    if (!body_weights.some((w) => !start_date || w.date >= start_date) || !(weight_kg > 0)) {
      return { weekly_avg: [], rate_kg_week: null, kcal_adjust: 0, message: 'Anota tu peso para empezar.' };
    }

    const sorted = body_weights
      .filter((w) => !start_date || w.date >= start_date)
      .sort((a, b) => a.date.localeCompare(b.date));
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
      .map(([week, kgs]) => ({ week, avg: mean(kgs) }));
    const weekly_avg = points.map(({ week, avg }) => ({ week, kg: roundTo(avg, 0.1) }));

    if (weekly_avg.length < NUTRITION.min_weeks) {
      return {
        weekly_avg,
        rate_kg_week: null,
        kcal_adjust: 0,
        message: 'Sigue pesándote para calcular tu tendencia.',
      };
    }

    const slope = linearSlope(points.map(({ week, avg }) => ({ x: week, y: avg })));
    const [min, max] = NUTRITION.rates[goal];
    const pct = (100 * slope) / weight_kg;
    const rate = roundTo(slope, 0.01);
    const inRange = pct >= min - 1e-9 && pct <= max + 1e-9;
    const targetKg = ((min + max) * weight_kg) / 200;
    const raw = (targetKg - slope) * NUTRITION.kcal_per_kg_week;
    const kcal_adjust = inRange ? 0 : roundTo(clamp(raw, -NUTRITION.clamp, NUTRITION.clamp), NUTRITION.step);
    const trend = roundTo(pct, 0.01);
    const summary = 'Tendencia de ' + trend + ' % por semana. ';
    const message =
      summary +
      (inRange
        ? 'Dentro del rango de tu objetivo.'
        : kcal_adjust === 0
          ? 'Sigue registrando tu peso.'
          : 'Ajuste orientativo para tu objetivo de ' +
            (kcal_adjust > 0 ? '+' : '') +
            kcal_adjust +
            ' kcal al día.');
    return {
      weekly_avg,
      rapidLoss: goal === 'cut' && pct < min - 1e-9,
      rate_kg_week: rate,
      rate_pct_week: trend,
      kcal_adjust,
      message,
    };
  }
}
