import { LEVEL_FACTOR, SEX_FACTOR } from '@/config/constants';
import type { Exercise, ExerciseMemory, Level, Sex } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { epley, loadFor, roundTo } from './math';

export interface BaselineConfig {
  sex: Sex;
  weight_kg: number;
  level: Level;
}

export interface BaselineInput {
  exercise: Exercise;
  memory?: ExerciseMemory;
  target: { reps: number; rir: number };
  stepOverride?: number;
}

export interface BaselineOutput {
  kg: number;
  source: 'memory' | 'estimate';
}

export class BaselineEngine extends BaseEngine<BaselineConfig, BaselineInput, BaselineOutput> {
  compute({ exercise, memory, target, stepOverride }: BaselineInput): BaselineOutput {
    const step = stepOverride ?? exercise.step_kg;
    if (memory && memory.ewma > 0) {
      const raw = loadFor(memory.ewma, target.reps, target.rir);
      return { kg: Math.max(step, roundTo(raw, step)), source: 'memory' };
    }
    const est =
      this.cfg.weight_kg *
      exercise.base_ratio *
      SEX_FACTOR[this.cfg.sex] *
      LEVEL_FACTOR[this.cfg.level];
    return { kg: Math.max(step, roundTo(est, step)), source: 'estimate' };
  }

  fromTest(kg: number, reps: number, rir = 1, date = '1970-01-01'): ExerciseMemory {
    const est = roundTo(epley(kg, reps, rir), 0.01);
    return {
      e1rm: est,
      ewma: est,
      slope: 0,
      sd: 0,
      last_kg: kg,
      last_reps: [reps],
      last_rir: rir,
      last_pain: 0,
      last_tech: 4,
      drops_in_row: 0,
      samples: [{ date, e1rm: est }],
      updated: date,
    };
  }
}
