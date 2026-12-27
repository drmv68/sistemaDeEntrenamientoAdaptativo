import { TRANSFER, LEVEL_FACTOR, SEX_FACTOR } from '@/config/constants';
import type { Exercise, ExerciseMemory, Level, Sex } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { isStrength } from './units';
import { pattern } from './substitution';
import { daysApart } from './returnPlan';
import { mean, clamp, epley, loadFor, roundTo } from './math';

export interface BaselineConfig {
  sex: Sex;
  weight_kg: number;
  level: Level;
  today?: string;
  history?: Record<string, ExerciseMemory>;
  catalog?: ReadonlyMap<string, Exercise>;
}

export interface BaselineInput {
  exercise: Exercise;
  memory?: ExerciseMemory;
  target: { reps: number; rir: number };
  stepOverride?: number;
}

export interface BaselineOutput {
  kg: number;
  source: 'memory' | 'estimate' | 'transfer';
}

export class BaselineEngine extends BaseEngine<BaselineConfig, BaselineInput, BaselineOutput> {
  private estimate(ex: Exercise) {
    return this.cfg.weight_kg * ex.base_ratio * SEX_FACTOR[this.cfg.sex] * LEVEL_FACTOR[this.cfg.level];
  }

  private transfer(ex: Exercise) {
    const { history, catalog } = this.cfg;
    if (!history || !catalog || !isStrength(ex.id)) return 1;
    const primary = Object.entries(ex.meta_obj.muscles).find(([, w]) => w === 1)?.[0];
    const ratios: number[] = [], direct: number[] = [], family: number[] = [];
    const kind = pattern(ex);
    for (const [id, memory] of Object.entries(history)) {
      const other = catalog.get(id);
      if (memory.pending_jump || !other || id === ex.id || !isStrength(id) || !(other.base_ratio > 0) || !(memory.ewma > 0))
        continue;
      if (other.meta_obj.home || memory.last_complete === false || (typeof memory.last_pain === "number" && memory.last_pain >= 2) ||
          (this.cfg.today && daysApart(memory.updated, this.cfg.today) > 42)) continue;
      const group = Object.entries(other.meta_obj.muscles).find(([, w]) => w === 1)?.[0];
      if (
        !(primary && primary === group) &&
        !ex.meta_obj.substitutes.includes(id) &&
        !other.meta_obj.substitutes.includes(ex.id)
      )
        continue;
      // Los ratios del catálogo describen una carga de trabajo de 8–10 reps. Comparar en la misma escala.
      const reference = epley(this.estimate(other), TRANSFER.referenceReps, TRANSFER.referenceRir);
      if (reference > 0) {
        const ratio = clamp(memory.ewma / reference, TRANSFER.min, TRANSFER.max);
        if (ex.meta_obj.substitutes.includes(id) || other.meta_obj.substitutes.includes(ex.id)) direct.push(ratio);
        else if (kind >= 0 && pattern(other) === kind) family.push(1 + (ratio - 1) * 0.75);
        else ratios.push(1 + (ratio - 1) * 0.5);
      }
    }
    if (direct.length) return mean(direct);
    if (family.length) return mean(family);
    return ratios.length ? clamp(mean(ratios), TRANSFER.min, TRANSFER.max) : 1;
  }

  compute({ exercise, memory, target, stepOverride }: BaselineInput): BaselineOutput {
    if (exercise.meta_obj.home) return { kg: 0, source: 'estimate' };
    const step = stepOverride ?? exercise.step_kg;
    if (memory && memory.ewma > 0) {
      const raw = loadFor(memory.ewma, target.reps, target.rir);
      return { kg: Math.max(step, roundTo(raw, step)), source: 'memory' };
    }
    const k = this.transfer(exercise);
    return {
      kg: Math.max(step, roundTo(this.estimate(exercise) * k, step)),
      source: k === 1 ? 'estimate' : 'transfer',
    };
  }

  fromTest(kg: number, reps: number, rir = 1, date = '1970-01-01'): ExerciseMemory {
    const est = roundTo(epley(kg, reps, rir), 0.01);
    return {
      e1rm: est,
      ewma: est,
      slope: 0,
      sd: 0,
      last_kg: kg,
      last_reps: [],
      last_rir: rir,
      last_pain: null,
      last_tech: null,
      drops_in_row: 0,
      samples: [{ date, e1rm: est }],
      updated: date,
    };
  }
}
