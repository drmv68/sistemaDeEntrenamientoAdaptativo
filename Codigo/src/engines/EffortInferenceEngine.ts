import { dailyState } from './daily';
import { INFERENCE_MAX_REPS, BOOST_COOLDOWN_DAYS, GOAL_PROFILES, PAIN_SHIFT_REPS } from '@/config/constants';
import { BaseEngine } from '@/engines/BaseEngine';
import { clamp, roundTo, repsFor, weeksBetween } from '@/engines/math';
import { isStrength } from '@/engines/units';
import type {
  CheckIn,
  ExerciseMemory,
  PlanGoal,
  PlanItem,
  PlanOverrideEntry,
  SetLog,
} from '@/types/contracts';

export interface EffortInput {
  sets: readonly SetLog[];
  prev?: ExerciseMemory;
  item: PlanItem;
}

export interface EffortOutput {
  inferred_rir: number;
  learned_rir: number;
  rep_drop_pct: number;
  near_failure: boolean;
}

export interface OverrideAdaptInput {
  goal: PlanGoal;
  baseItem: PlanItem;
  effectiveItem: PlanItem;
  memory: ExerciseMemory;
  sets: readonly SetLog[];
  checkin?: CheckIn;
  volumeAlert?: 'low' | 'ok' | 'high';
  existing?: PlanOverrideEntry;
  date: string;
}

/**
 * Motor matemático de inferencia automática de RIR (sin obligar al usuario a marcar RIR):
 * 1) Caída intraserie con peso constante (ej. [12, 12, 9] o [10, 8, 6] => RIR ~0-0.5)
 * 2) Reserva estimada por Epley contra la memoria global (ewma) del ejercicio
 * 3) Aprendizaje progresivo global (learned_rir) conservado al cambiar de plan
 */
export class EffortInferenceEngine extends BaseEngine<Record<string, never>, EffortInput, EffortOutput> {
  constructor() {
    super({});
  }

  compute({ sets, prev, item }: EffortInput): EffortOutput {
    const valid = sets
      .filter((s) => isStrength(s.ex_id) && s.reps > 0 && s.kg > 0)
      .sort((a, b) => a.set_idx - b.set_idx);

    if (valid.length === 0) {
      const base = prev?.learned_rir ?? item.rir;
      return { inferred_rir: base, learned_rir: base, rep_drop_pct: 0, near_failure: false };
    }

    const first = valid[0]!;
    const last = valid[valid.length - 1]!;

    // 1) Caída intraserie en el bloque final al peso de trabajo (evita perderla si S1 fue de ajuste)
    const workTail: SetLog[] = [];
    for (let i = valid.length - 1; i >= 0; i--) {
      if (valid[i]!.kg === last.kg) workTail.unshift(valid[i]!);
      else break;
    }
    const sameWeight = item.technique === 'normal' && workTail.length >= 2;
    const refFirst = workTail[0] ?? first;
    const repDropPct =
      sameWeight && refFirst.reps > 0 ? Math.max(0, (refFirst.reps - last.reps) / refFirst.reps) : 0;

    let dropRir: number;
    if (!sameWeight) {
      // Con una sola serie efectiva o peso variable, partimos del RIR aprendido o del objetivo del plan
      dropRir = prev?.learned_rir ?? item.rir;
    } else if (repDropPct >= 0.25) {
      dropRir = 0; // Caída >= 25 % -> fallo / al límite real
    } else if (repDropPct >= 0.18) {
      dropRir = 0.5;
    } else if (repDropPct >= 0.12) {
      dropRir = 1;
    } else if (repDropPct >= 0.05) {
      dropRir = 1.5;
    } else {
      // Mismas reps en todas las series: margen cómodo o ritmo constante
      dropRir = last.reps >= item.rep_max ? Math.max(item.rir, 2) : Math.max(item.rir, 1.5);
    }

    // 2) Reserva de fuerza respecto a memoria global (e1RM / EWMA) usando inversa de Epley
    let epleyRir: number | null = null;
    if (prev && prev.ewma > 0 && last.kg > 0 && last.reps <= INFERENCE_MAX_REPS) {
      const maxRepsAtKg = repsFor(prev.ewma, last.kg);
      epleyRir = clamp(maxRepsAtKg - last.reps, 0, 4);
    }

    // 3) Fusión ponderada (prioriza caída real intraserie cuando existe)
    const blended = sameWeight
      ? epleyRir !== null
        ? 0.65 * dropRir + 0.35 * epleyRir
        : dropRir
      : epleyRir !== null
        ? 0.55 * epleyRir + 0.45 * (prev?.learned_rir ?? item.rir)
        : (prev?.learned_rir ?? item.rir);

    const inferred = roundTo(clamp(blended, 0, 4), 0.5);

    // 4) Memoria global progresiva (EWMA suave alpha = 0.35) que viaja entre planes
    const learned = roundTo(
      prev?.learned_rir !== undefined ? 0.35 * inferred + 0.65 * prev.learned_rir : inferred,
      0.1,
    );

    return {
      inferred_rir: inferred,
      learned_rir: learned,
      rep_drop_pct: roundTo(repDropPct * 100, 1),
      near_failure: inferred <= 0.5 || repDropPct >= 0.2,
    };
  }

  /**
   * Genera o actualiza un "sparse diff" para la tabla user_plan_overrides.
   * Devuelve undefined si el ejercicio no necesita apartarse del plan base.
   */
  adaptOverride(input: OverrideAdaptInput): PlanOverrideEntry | undefined {
    const { goal, baseItem, effectiveItem, memory, sets, checkin, volumeAlert, existing, date } = input;
    const profile = GOAL_PROFILES[goal];
    const maxPain = sets.reduce((m, s) => Math.max(m, s.pain), 0);
    const minTech = sets.reduce((m, s) => Math.min(m, s.tech), 5);
    const effort = this.compute({ sets, prev: memory, item: effectiveItem });

    // Regla 1: Dolor === 2 (dolor 1 se ignora porque el cuerpo recupera solo; dolor 3 lo maneja cut_pain)
    if (maxPain === PAIN_SHIFT_REPS && effectiveItem.rep_max < 18) {
      const nextMin = Math.min(15, baseItem.rep_min + 2);
      const nextMax = Math.min(20, baseItem.rep_max + 3);
      return {
        ...existing,
        rep_min: nextMin,
        rep_max: nextMax,
        rir: Math.max(effectiveItem.rir, 2),
        reason: `Molestia moderada (dolor 2): ampliamos a ${nextMin}–${nextMax} reps con menos carga articular.`,
        source: 'auto',
        updated_at: date,
      };
    }

    // Regla 2: Recorte preventivo (-1 serie) por fatiga severa o sobrecarga en definición
    const tiredCheckin = Boolean(checkin && (checkin.energy <= 2 || checkin.sleep_h < 6));
    const cutStrain = profile.deload_cut_sets && tiredCheckin && (effort.rep_drop_pct >= 18 || minTech <= 3);
    if (
      (effort.rep_drop_pct >= 25 || cutStrain) &&
      tiredCheckin &&
      effectiveItem.sets > Math.max(2, baseItem.sets - 1)
    ) {
      const nextSets = Math.max(2, effectiveItem.sets - 1);
      return {
        ...existing,
        sets: nextSets,
        ...(profile.deload_cut_sets ? { goal } : {}),
        reason: profile.deload_cut_sets
          ? `Objetivo ${profile.label}: fatigado hoy, ajustamos a ${nextSets} series efectivas para proteger recuperación.`
          : `Caída fuerte de repeticiones (${effort.rep_drop_pct} %) con fatiga: ajustamos a ${nextSets} series efectivas.`,
        source: 'auto',
        updated_at: date,
      };
    }

    // Regla 3: Aumento inteligente (+1 serie, máx +2 sobre base) solo si el objetivo lo permite,
    // dolor <= 1, buena técnica, sin alerta de volumen alto, y estancamiento >= 2 sesiones
    if (
      profile.allow_volume_boost &&
      (!memory.last_boost || weeksBetween(memory.last_boost, date) * 7 >= BOOST_COOLDOWN_DAYS) &&
      dailyState(checkin) !== 'protect' &&
      (!existing?.updated_at || weeksBetween(existing.updated_at, date) * 7 >= BOOST_COOLDOWN_DAYS) &&
      memory.last_complete !== false &&
      maxPain <= 1 &&
      minTech >= 4 &&
      volumeAlert !== 'high' &&
      (memory.stagnant_sessions ?? 0) >= 2 &&
      effectiveItem.sets < baseItem.sets + 2
    ) {
      const nextSets = effectiveItem.sets + 1;
      return {
        ...existing,
        sets: nextSets,
        goal,
        reason: `Varias sesiones estables con buena técnica (${profile.label}): sumamos a ${nextSets} series.`,
        source: 'auto',
        updated_at: date,
      };
    }

    // Regla 4: Objetivo Fuerza en compuestos pesados con rango demasiado alto
    if (goal === 'strength' && maxPain <= 1 && minTech >= 4 && baseItem.rep_min >= 8 && !existing?.rep_min) {
      const nextMin = Math.max(4, baseItem.rep_min + profile.rep_bias);
      const nextMax = Math.max(nextMin + 2, baseItem.rep_max + profile.rep_bias);
      return {
        ...existing,
        rep_min: nextMin,
        rep_max: nextMax,
        rir: Math.max(baseItem.rir, profile.rir_floor),
        goal,
        reason: `Objetivo Ganar fuerza: ajustado a ${nextMin}–${nextMax} reps para priorizar carga.`,
        source: 'auto',
        updated_at: date,
      };
    }

    return existing;
  }
}
