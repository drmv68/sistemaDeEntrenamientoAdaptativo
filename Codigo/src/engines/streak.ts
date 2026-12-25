import { hasLegacyDefaults, validTech, validateTrainingEvidence } from './evidence';
import type { ExerciseMemory, Prediction, SessionItemDTO, UserState } from '@/types/contracts';
import { TECH_MIN_PROGRESS } from '@/config/constants';
import { addDays } from './math';
import { isStrength } from './units';

type Day = NonNullable<UserState['recentTraining']>[number];

// Un cierre corregido sustituye al original. Dos turnos nunca valen dos días.
export function recordTurn(history: Day[] = [], turn: Day) {
  return [...history.filter((t) => t.date !== turn.date || t.key !== turn.key), turn]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-24);
}

export function strongRun(history: Day[] = [], today: string) {
  const since = addDays(today, -10);
  const dates = new Set<string>();
  const easy = new Map<string, string>();
  for (let i = history.length - 1; i >= 0; i--) {
    const t = history[i]!;
    if (t.date > today) continue;
    if (t.date < since) break;
    if (!t.good) {
      if (dates.has(t.date)) return new Map<string, string>();
      break;
    }
    if (t.date === today) continue;
    dates.add(t.date);
    for (const id of t.easy) if (!easy.has(id)) easy.set(id, t.date);
  }
  return dates.size >= 4 ? easy : new Map<string, string>();
}

// Solo premiar una marca por encima de la propuesta, nunca la aceptación de los valores precargados.
export function turnEvidence(items: SessionItemDTO[], ready: boolean) {
  const strength = items.filter((i) => !i.home && isStrength(i.ex_id));
  const good =
    ready &&
    strength.length > 0 &&
    strength.every(
      ({ done, prediction: p, plan }) =>
        done.length === p.sets &&
        done.every(
          (s, index) =>
            validateTrainingEvidence(s) &&
            !hasLegacyDefaults(s) &&
            s.pain === 0 &&
            validTech(s.tech) &&
            s.tech >= TECH_MIN_PROGRESS &&
            ((index > 0 && plan.technique !== 'normal') || (s.kg >= p.kg && s.reps >= plan.rep_min)),
        ),
    );
  const easy = good
    ? strength
        .filter(
          ({ done, prediction: p, plan }) =>
            plan.technique === 'normal' &&
            p.sets >= 2 &&
            p.kg > 0 &&
            ['new', 'reps_up', 'up', 'hold'].includes(p.action) &&
            done.every((s) => s.kg === p.kg && s.reps > p.reps && (!s.effort_reported || s.rir >= p.rir)),
        )
        .map((i) => i.ex_id)
    : [];
  return { good, easy };
}

export function roomForExtra(memory: ExerciseMemory, base: Prediction, lastEasy?: string) {
  return (
    lastEasy === memory.updated &&
    base.action === 'reps_up' &&
    memory.last_complete === true &&
    memory.last_reps.length >= base.sets &&
    memory.last_pain === 0 &&
    validTech(memory.last_tech) &&
    memory.last_tech >= TECH_MIN_PROGRESS &&
    memory.drops_in_row === 0 &&
    memory.last_rir >= base.rir &&
    memory.last_reps.every((r) => r === base.reps - 1)
  );
}
