import type { ExerciseMemory, Level, PlanItem, SetLog } from '@/types/contracts';
import { epley, roundTo } from './math';

// Un cero declarado sí es un esfuerzo al límite. Una omisión conserva su procedencia.
export function prescribedEffort(set: SetLog, target: number) {
  return set.effort_reported === false ? { ...set, rir: target } : set;
}

// Márgenes de producto para el segundo salto, no porcentajes de éxito pronosticados.
const extra = {
  intermedio: { min: 6, fraction: 1, ceiling: 0.04 },
  avanzado: { min: 4, fraction: 0.75, ceiling: 0.05 },
};

export function nextLoad(
  mem: ExerciseMemory,
  item: PlanItem,
  step: number,
  level: Level,
  singleOnly = false,
) {
  const first = roundTo((Math.floor(mem.last_kg / step + 1e-8) + 1) * step, step);
  const second = roundTo(first + step, step);
  const recent = [...new Map(mem.samples.slice(-12)
    .filter(s => !s.partial && !s.test && Number.isFinite(s.e1rm) && s.e1rm > 0)
    .map(s => [s.date, s])).values()];
  const support = (kg: number) => {
    const required = roundTo(epley(kg, item.rep_min, item.rir), 0.01);
    const hits = recent.filter((s) => s.e1rm >= required).length;
    return { hits, total: recent.length, required };
  };
  const rule = level === 'novato' ? null : extra[level];
  const test = support(second);
  const two =
    !singleOnly &&
    rule &&
    test.total >= rule.min &&
    test.hits / test.total >= rule.fraction &&
    mem.e1rm >= test.required &&
    mem.slope >= 0 &&
    mem.drops_in_row === 0 &&
    second <= mem.last_kg * (1 + rule.ceiling) + 1e-8;
  const kg = two ? second : first;
  return {
    kg,
    evidence: {
      ...(two ? test : support(first)),
      steps: two ? 2 : 1,
      level,
      assumed: mem.effort_reported === false,
    },
  };
}
