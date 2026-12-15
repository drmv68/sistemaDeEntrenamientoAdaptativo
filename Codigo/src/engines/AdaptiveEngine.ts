import {
  DELOAD_RIR_PLUS,
  DELOAD_SET_FACTOR,
  DROP_TOLERANCE,
  DROPS_FOR_DELOAD,
  EWMA_ALPHA,
  PAIN_LOAD_CUT,
  PAIN_STOP,
  PROJECTION_WEEKS,
  SAMPLES_MAX,
  SLOPE_WINDOW,
  TECH_CONSOLIDATE,
  TECH_MIN_PROGRESS,
  WEEK_DROPS_FOR_DELOAD,
} from '@/config/constants';
import { COPY } from '@/config/copy';
import type {
  Level,
  ExerciseMemory,
  PlanItem,
  Prediction,
  PredictionAction,
  SetLog,
} from '@/types/contracts';
import { nextLoad } from './progression';
import { isStrength } from './units';
import { BaseEngine } from './BaseEngine';
import { addDays, epley, linearSlope, roundTo, sd, weeksBetween } from './math';

export interface AdaptiveConfig {
  level?: Level;
  today: string;
}

export interface AdaptiveInput {
  item: PlanItem;
  memory?: ExerciseMemory;
  baselineKg: number;
  is_deload: boolean;
  step_kg: number;
  substitutes: string[];
}

export class AdaptiveEngine extends BaseEngine<AdaptiveConfig, AdaptiveInput, Prediction> {
  compute(input: AdaptiveInput): Prediction {
    return this.predict(input.item, input.memory, input.baselineKg, {
      is_deload: input.is_deload,
      step_kg: input.step_kg,
      substitutes: input.substitutes,
    });
  }

  updateMemory(
    prev: ExerciseMemory | undefined,
    sets: readonly SetLog[],
    date = this.cfg.today,
    expectedSets?: number,
    technique: PlanItem['technique'] = 'normal',
  ): ExerciseMemory | undefined {
    const valid = sets
      .filter((s) => isStrength(s.ex_id) && s.reps > 0 && s.kg > 0)
      .sort((a, b) => a.set_idx - b.set_idx);
    if (valid.length === 0) return prev;

    const sessionE1rm = Math.max(...valid.map((s) => epley(s.kg, s.reps, s.rir)));
    const ewma = prev ? EWMA_ALPHA * sessionE1rm + (1 - EWMA_ALPHA) * prev.ewma : sessionE1rm;

    const samples = [...(prev?.samples ?? []), { date, e1rm: roundTo(sessionE1rm, 0.01) }].slice(
      -SAMPLES_MAX,
    );

    const win = samples.slice(-SLOPE_WINDOW);
    const slope =
      win.length >= 2 && win[0]
        ? linearSlope(win.map((s) => ({ x: weeksBetween(win[0]!.date, s.date), y: s.e1rm })))
        : 0;

    const sdVal = sd(win.map((s) => s.e1rm));
    const dropped = prev ? sessionE1rm < prev.ewma * DROP_TOLERANCE : false;
    const dropsInRow = dropped ? (prev?.drops_in_row ?? 0) + 1 : 0;

    const last = valid[valid.length - 1]!;
    const dropSet = technique === 'drop_set';
    const consistentLoad = valid.every((s, i) =>
      dropSet ? i === 0 || s.kg <= valid[i - 1]!.kg : s.kg === last.kg,
    );
    const maxPain = Math.max(...valid.map((s) => s.pain));

    return {
      e1rm: roundTo(sessionE1rm, 0.01),
      ewma: roundTo(ewma, 0.01),
      slope: roundTo(slope, 0.01),
      sd: roundTo(sdVal, 0.01),
      effort_reported: last.effort_reported,
      last_kg: dropSet ? valid[0]!.kg : last.kg,
      last_complete: valid.length >= (expectedSets ?? 1) && consistentLoad,
      last_reps: valid.map((s) => s.reps),
      last_rir: last.rir,
      last_pain: maxPain,
      last_tech: Math.min(...valid.map((s) => s.tech)),
      drops_in_row: dropsInRow,
      samples,
      updated: date,
    };
  }

  predict(
    item: PlanItem,
    mem: ExerciseMemory | undefined,
    baselineKg: number,
    ctx: { scheduled?: boolean; is_deload: boolean; step_kg: number; substitutes: string[] },
  ): Prediction {
    const { is_deload, step_kg, substitutes } = ctx;
    const make = (
      action: PredictionAction,
      kg: number,
      reps: number,
      sets = item.sets,
      rir = item.rir,
      swap_to?: string,
    ): Prediction => ({
      kg,
      reps,
      sets,
      rir,
      action,
      reason_simple: COPY.reason[action],
      ...(swap_to ? { swap_to } : {}),
    });

    if (!isStrength(item.ex_id))
      return {
        ...make('hold', 0, item.rep_min),
        rir: 0,
        reason_simple: 'Registra la distancia o el tiempo real.',
      };
    // El Excel ya prescribe el volumen y esfuerzo de la semana ligera.
    if (ctx.scheduled && (!mem || mem.last_pain < PAIN_STOP))
      return make(
        'deload',
        mem?.last_kg && mem.last_reps.length ? Math.min(mem.last_kg, baselineKg) : baselineKg,
        item.rep_min,
      );
    // 1. Sin historial previo -> estimación inicial
    if (!mem || mem.last_reps.length === 0) {
      return make('new', baselineKg, item.rep_min);
    }

    // 2. Dolor articular relevante -> bajar 10% y sugerir sustituto
    if (mem.last_pain >= PAIN_STOP) {
      const cutKg = Math.max(step_kg, roundTo(mem.last_kg * (1 - PAIN_LOAD_CUT), step_kg));
      return make('cut_pain', cutKg, item.rep_min, item.sets, item.rir, substitutes[0]);
    }

    // 3. Semana de descarga -> mantener carga, recortar series y subir RIR
    if (is_deload) {
      const deloadSets = Math.max(1, Math.round(item.sets * DELOAD_SET_FACTOR));
      return make('deload', mem.last_kg, item.rep_min, deloadSets, item.rir + DELOAD_RIR_PLUS);
    }

    // Técnicas de densidad: progresar solo con la serie de activación (S1)
    const evalReps = item.technique === 'normal' ? mem.last_reps : mem.last_reps.slice(0, 1);

    if (!(mem.last_complete ?? mem.last_reps.length >= item.sets)) {
      return make('hold', mem.last_kg, item.rep_min);
    }
    // 4. Todas las series evaluables en el tope con RIR y técnica limpia -> subir peso
    if (
      evalReps.every((r) => r >= item.rep_max) &&
      mem.last_pain === 0 &&
      mem.last_rir >= item.rir &&
      mem.last_tech >= TECH_MIN_PROGRESS
    ) {
      const { kg, evidence } = nextLoad(mem, item, step_kg, this.cfg.level ?? 'novato');
      return { ...make('up', kg, item.rep_min), evidence };
    }

    // 5. No llegó al mínimo, se pasó de esfuerzo o técnica sucia -> consolidar
    if (
      Math.min(...evalReps) < item.rep_min ||
      (mem.effort_reported !== false && mem.last_rir < item.rir - 1) ||
      mem.last_tech <= TECH_CONSOLIDATE
    ) {
      return make('consolidate', mem.last_kg, item.rep_min);
    }

    // 6. En rango -> mantener peso e intentar +1 rep
    const nextReps = Math.min(Math.max(...evalReps) + 1, item.rep_max);
    return make('reps_up', mem.last_kg, nextReps);
  }

  project(mem: ExerciseMemory, weeksAhead = PROJECTION_WEEKS): { date: string; e1rm: number }[] {
    const slope = mem.slope;
    const out: { date: string; e1rm: number }[] = [];
    const anchor = mem.updated || this.cfg.today;
    for (let w = 1; w <= weeksAhead; w++) {
      out.push({
        date: addDays(anchor, w * 7),
        e1rm: roundTo(Math.max(0, mem.ewma + slope * w), 0.1),
      });
    }
    return out;
  }

  needsDeload(memories: readonly ExerciseMemory[], weekDrops: number): boolean {
    if (weekDrops >= WEEK_DROPS_FOR_DELOAD) return true;
    return memories.some((m) => m.drops_in_row >= DROPS_FOR_DELOAD);
  }
}
