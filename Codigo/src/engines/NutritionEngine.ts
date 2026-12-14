import { NUTRITION } from '@/config/constants';
import type { NutritionInsight } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { clamp, linearSlope, mean, roundTo, weeksBetween } from './math';

export interface NutritionInput {
  body_weights: readonly { date: string; kg: number }[];
  start_date?: string | null;
}

export class NutritionEngine extends BaseEngine<Record<string, never>, NutritionInput, NutritionInsight> {
  constructor() {
    super({});
  }

  compute({ body_weights, start_date }: NutritionInput): NutritionInsight {
    if (body_weights.length === 0) {
      return { weekly_avg: [], rate_kg_week: null, kcal_adjust: 0, message: 'Anota tu peso para empezar.' };
    }

    const sorted = body_weights.filter(w => !start_date || w.date >= start_date).sort((a, b) => a.date.localeCompare(b.date));
    const anchor = start_date ?? sorted[0]!.date;

    const byWeek = new Map<number, number[]>();
    for (const w of sorted) {
      const week = Math.max(1, Math.floor(weeksBetween(anchor, w.date)) + 1);
      const list = byWeek.get(week) ?? [];
      list.push(w.kg);
      byWeek.set(week, list);
    }

    const weekly_avg = [...byWeek.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([week, kgs]) => ({ week, kg: roundTo(mean(kgs), 0.1) }));

    if (weekly_avg.length < NUTRITION.min_weeks) {
      return {
        weekly_avg,
        rate_kg_week: null,
        kcal_adjust: 0,
        message: 'Sigue pesándote para calcular tu tendencia.',
      };
    }

    const rate = roundTo(
      linearSlope(weekly_avg.map((w) => ({ x: w.week, y: w.kg }))),
      0.01,
    );

    if (rate >= NUTRITION.gain_min && rate <= NUTRITION.gain_max) {
      return {
        weekly_avg,
        rate_kg_week: rate,
        kcal_adjust: 0,
        message: 'Subes al ritmo ideal. Mantén lo que comes.',
      };
    }

    const targetMid = (NUTRITION.gain_min + NUTRITION.gain_max) / 2;
    const rawAdjust = (targetMid - rate) * NUTRITION.kcal_per_kg_week;
    const kcal_adjust = roundTo(
      clamp(rawAdjust, -NUTRITION.clamp, NUTRITION.clamp),
      NUTRITION.step,
    );

    const message =
      kcal_adjust > 0
        ? `Tu peso sube lento (${rate} kg/sem). Sube ~${kcal_adjust} kcal al día.`
        : `Subes muy rápido (${rate} kg/sem). Baja ~${Math.abs(kcal_adjust)} kcal al día.`;

    return { weekly_avg, rate_kg_week: rate, kcal_adjust, message };
  }
}
