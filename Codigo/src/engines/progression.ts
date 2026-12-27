import type { ExerciseMemory, Level, PlanItem, SetLog } from '@/types/contracts';
import { STEP_OPTIONS, TECH_MIN_PROGRESS } from '@/config/constants';
import { epley, roundTo } from './math';
import { validTech } from './evidence';
import { daysApart } from './returnPlan';

// Un cero declarado sí es un esfuerzo al límite. Una omisión conserva su procedencia.
export function prescribedEffort(set: SetLog, target: number) {
  return set.effort_reported === false ? { ...set, rir: target } : set;
}

// Márgenes de producto para el segundo salto, no porcentajes de éxito pronosticados.
const extra = {
  intermedio: { min: 6, fraction: 1, ceiling: 0.04 },
  avanzado: { min: 4, fraction: 0.75, ceiling: 0.05 },
};

function nextMultiple(weight: number, step: number) {
  return roundTo((Math.floor(weight / step + 1e-8) + 1) * step, step);
}

// La referencia del intento es la ficha congelada al entrenar, nunca una meta recalculada.
type Attempts = Pick<ExerciseMemory, 'stepMiss' | 'extraMiss'>;

// Ventanas máximas. Cumplir la meta real libera el intento antes de que caduque.
export function recentAttempts(memory: ExerciseMemory, date: string): Attempts {
  const { stepMiss, extraMiss } = memory;
  return {
    stepMiss: stepMiss && stepMiss.date <= date && daysApart(stepMiss.date, date) <= 28 ? stepMiss : undefined,
    extraMiss: extraMiss && extraMiss.date <= date && daysApart(extraMiss.date, date) <= 14 ? extraMiss : undefined,
  };
}

type StepResult = {
  item?: PlanItem; sets: readonly SetLog[]; date: string; comparable: boolean;
  proposedKg?: number; proposedReps?: number;
};

export function learnStep(previous: ExerciseMemory | undefined, result: StepResult): Attempts {
  if (!previous) return {};
  const { item, sets, date, comparable, proposedKg, proposedReps } = result;
  const active = recentAttempts(previous, date);
  if (!comparable || !item || item.technique !== 'normal' ||
      previous.pending_jump || previous.pain_guard || proposedKg === undefined ||
      proposedReps === undefined || sets.length !== item.sets ||
      !sets.every(s => s.confirmed && (s.source === 'web' || s.source === 'watch') &&
        s.kg === proposedKg && (s.pain === null || s.pain === 0) &&
        (s.tech === null || (validTech(s.tech) && s.tech >= TECH_MIN_PROGRESS)))) return active;

  const achieved = Math.min(...sets.map(s => s.reps));
  if (active.extraMiss && (proposedKg !== active.extraMiss.kg || achieved >= active.extraMiss.target))
    active.extraMiss = undefined;
  if (proposedReps > item.rep_max && achieved < proposedReps)
    active.extraMiss = { kg: proposedKg, target: proposedReps, date };

  const miss = active.stepMiss;
  if (miss && proposedKg >= miss.to && achieved >= item.rep_min) active.stepMiss = undefined;
  if (proposedReps !== item.rep_min || achieved >= proposedReps) return active;

  const shortBy = proposedReps - achieved;
  // Un segundo fallo con el mismo peso conserva el escalón de origen.
  if (miss && miss.to === proposedKg && previous.last_kg === proposedKg)
    active.stepMiss = { ...miss, shortBy: Math.max(miss.shortBy, shortBy), date };
  else if (previous.last_kg < proposedKg && previous.last_reps.length === item.sets &&
      previous.last_reps.every(r => r >= item.rep_max))
    active.stepMiss = { from: previous.last_kg, to: proposedKg, before: Math.min(...previous.last_reps), shortBy, date };
  return active;
}

// Solo se sugiere una opción de la ficha. El usuario sabe qué incrementos ofrece su máquina.
export function smallerStepHint(weight: number, step: number, supports: (kg: number) => boolean) {
  const next = nextMultiple(weight, step);
  const smaller = STEP_OPTIONS.findLast(option => {
    if (option >= step) return false;
    const kg = nextMultiple(weight, option);
    return kg < next && kg <= weight * 1.10 &&
      roundTo(weight, option) === weight && supports(kg);
  });
  return smaller
    ? 'Mantén el peso. Si tu equipo lo permite, elige un salto de ' + String(smaller).replace('.', ',') + ' kg en «Algo no fue bien».'
    : 'Mantén el peso y las repeticiones. El siguiente salto todavía es grande.';
}

export function nextLoad(
  mem: ExerciseMemory,
  item: PlanItem,
  step: number,
  level: Level,
  singleOnly = false,
) {
  const first = nextMultiple(mem.last_kg, step);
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
