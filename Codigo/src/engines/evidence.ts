import type { PlanItem, SetLog, SessionLog, ExerciseMemory } from '@/types/contracts';
import { isStrength } from './units';

export function trainingContext(item: PlanItem) {
  return JSON.stringify([item.rep_min,item.rep_max,item.sets,item.tempo,item.technique]);
}

export function known(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validPain(value: unknown): value is number {
  return known(value) && Number.isInteger(value) && value >= 0 && value <= 3;
}

export function validTech(value: unknown): value is number {
  return known(value) && Number.isInteger(value) && value >= 1 && value <= 5;
}

// Los clientes V1 enviaban siempre 4/0 sin evaluar el esfuerzo.
export function hasLegacyDefaults(s: SetLog) {
  return (
    !s.ratings_explicit &&
    (s.source === 'web' ||
      ((s.source === 'watch' || s.source === 'watch_import') && !s.confidence_level)) &&
    s.tech === 4 &&
    s.pain === 0
  );
}

// Una alerta explícita se conserva aunque falten otras respuestas.
// Una evaluación favorable requiere cobertura de todas las series.
export function ratings(sets: readonly SetLog[]) {
  let maxPain: number | null = null,
    minTech: number | null = null;
  let allPain = true,
    allTech = true;
  for (const s of sets) {
    const legacy = hasLegacyDefaults(s);
    if (!legacy && validPain(s.pain)) maxPain = maxPain === null ? s.pain : Math.max(maxPain, s.pain);
    else allPain = false;
    if (!legacy && validTech(s.tech)) minTech = minTech === null ? s.tech : Math.min(minTech, s.tech);
    else allTech = false;
  }
  return {
    maxPain: allPain || (known(maxPain) && maxPain >= 2) ? maxPain : null,
    minTech: allTech || (known(minTech) && minTech <= 3) ? minTech : null,
  };
}

export function validateTrainingEvidence(s: SetLog) {
  // Los registros web anteriores al versionado son manuales. Las importaciones siempre requieren confirmación.
  return (
    s.confirmed !== false &&
    s.confidence_level !== 'estimated' &&
    ((s.source !== 'watch_import' && s.source !== 'watch') || s.confirmed === true) &&
    !s.homeUnit && known(s.kg) &&
    isStrength(s.ex_id) &&
    s.kg > 0 &&
    s.kg <= 1000 &&
    Number.isInteger(s.reps) &&
    s.reps > 0 &&
    s.reps <= 100
  );
}

// Vista previa sin escrituras. Nunca reemplazar una memoria con historial truncado o ambiguo.
export function rebuildExerciseMemory(
  exId: string,
  current: ExerciseMemory | undefined,
  logs: readonly SessionLog[],
  engine: import('./AdaptiveEngine').AdaptiveEngine,
) {
  let candidate: ExerciseMemory | undefined;
  const skipped: string[] = [],
    seen = new Set<string>();
  for (const log of [...logs].sort(
    (a, b) =>
      a.session_date.localeCompare(b.session_date) ||
      (a.closed_at ?? '').localeCompare(b.closed_at ?? ''),
  )) {
    const obj = log.log_obj,
      raw = obj.sets.filter((s) => s.ex_id === exId),
      sets = raw.filter(validateTrainingEvidence);
    if (!raw.length) continue;
    const target = Object.values(obj.targets ?? {}).find(
      (t) => (t.effective_id ?? t.plan.ex_id) === exId,
    );
    if (
      !log.closed_at ||
      obj.pending_close ||
      obj.deload ||
      !target ||
      obj.segments?.length ||
      !sets.length ||
      sets.some((s) => seen.has(s.id) || s.confirmed !== true) ||
      new Set(sets.map((s) => s.set_idx)).size !== sets.length ||
      new Set(sets.map((s) => s.id)).size !== sets.length
    ) {
      skipped.push(log.id);
      continue;
    }
    sets.forEach((s) => seen.add(s.id));
    const before = candidate;
    candidate = engine.updateMemory(
      candidate,
      structuredClone(sets).map((s) => ({ ...s, source: s.source ?? 'web' })),
      log.session_date,
      sets.length === raw.length ? target.prediction.sets : Infinity,
      target.plan.technique,
      { ...target.plan, rir: target.prediction.rir },
      target.prediction.kg,
      target.prediction.reps,
      !!(obj.progressionProtected || obj.retroactive || (obj.reported && obj.checkin.pain)),
    );
    if (candidate && candidate !== before && sets.length !== raw.length) {
      const warning = ratings(
        raw.filter((s) => s.confirmed !== false && s.confidence_level !== 'estimated'),
      ).maxPain;
      if (known(warning) && warning >= 2) {
        candidate.last_pain = warning;
        candidate.pain_guard = 2;
      }
      candidate.last_complete = false;
      candidate.drops_in_row = before?.drops_in_row ?? 0;
      candidate.stagnant_sessions = before?.stagnant_sessions ?? 0;
    }
  }
  return {
    current,
    candidate,
    skipped,
    delta: current && candidate ? candidate.e1rm - current.e1rm : null,
  };
}
