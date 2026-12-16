import type { SetLog, SessionLog, ExerciseMemory } from '@/types/contracts';
import { isStrength } from './units';

export function validateTrainingEvidence(s: SetLog) {
  // Los registros web anteriores al versionado son manuales. Las importaciones siempre requieren confirmación.
  return (
    s.confirmed !== false &&
    (s.source !== 'watch_import' || s.confirmed === true) &&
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
  for (const log of [...logs].sort((a, b) => (a.closed_at ?? '').localeCompare(b.closed_at ?? ''))) {
    const obj = log.log_obj,
      sets = obj.sets.filter((s) => s.ex_id === exId);
    if (!sets.length) continue;
    const target = Object.values(obj.targets ?? {}).find((t) => (t.effective_id ?? t.plan.ex_id) === exId);
    if (
      !log.closed_at ||
      obj.pending_close ||
      obj.deload ||
      !target ||
      obj.segments?.length ||
      sets.some((s) => !validateTrainingEvidence(s) || seen.has(s.id) || s.confirmed !== true) ||
      new Set(sets.map((s) => s.set_idx)).size !== sets.length ||
      new Set(sets.map((s) => s.id)).size !== sets.length
    ) {
      skipped.push(log.id);
      continue;
    }
    sets.forEach((s) => seen.add(s.id));
    candidate = engine.updateMemory(
      candidate,
      structuredClone(sets),
      log.session_date,
      target.prediction.sets,
      target.plan.technique,
      target.plan,
    );
  }
  return { current, candidate, skipped, delta: current && candidate ? candidate.e1rm - current.e1rm : null };
}
