import { MUSCLE_IDS } from '@/config/muscles';
import type { Exercise, HomeExercise, Plan, SessionLog, MuscleId } from '@/types/contracts';
import { coveredTurns } from './adherence';

type Source = {
  name: string;
  unit: HomeExercise['unit'];
  amount: number;
  sets: number;
  perSide: boolean;
  easy: number;
  hard: number;
};
export type HomeZone = {
  muscle: MuscleId;
  state: 'pending' | 'active' | 'work' | 'goal';
  done: number;
  target: number;
  sources: Source[];
};

// Solo lectura. Las unidades se conservan por movimiento y nunca pasan a la matriz de fuerza.
export function homeActivity(
  plan: Plan,
  week: number,
  logs: SessionLog[],
  exercises: Map<string, Exercise>,
  swaps: Record<string, string>,
  today: string,
) {
  if (!plan.plan_obj.bodyweight) return undefined;
  const zones = new Map<MuscleId, HomeZone>(
    MUSCLE_IDS.map((m) => [m, { muscle: m, state: 'pending', target: 0, done: 0, sources: [] }]),
  );
  const groups = (ex: Exercise) => MUSCLE_IDS.filter((m) => ex.meta_obj.muscles[m]).map((m) => zones.get(m)!);
  const turns = plan.plan_obj.weeks[week] ?? {};
  const optional = new Set(plan.plan_obj.optional_turns);
  const records = logs.filter(
    (l) =>
      l.plan_id === plan.id && l.week_num === week && l.session_date <= today && !l.log_obj.pending_close,
  );
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const key = (day: string, id: string) => JSON.stringify([day, id]);
  for (const log of records) {
    const obj = log.log_obj;
    for (const set of obj.sets) {
      const ex = exercises.get(set.ex_id);
      const home = ex?.meta_obj.home;
      if (
        !ex ||
        !home ||
        set.confirmed === false ||
        seen.has(set.id) ||
        !Number.isFinite(set.reps) ||
        set.reps <= 0 ||
        (set.homeUnit && set.homeUnit !== home.unit) ||
        (obj.retroactive && !obj.confirmed?.includes(set.ex_id))
      )
        continue;
      seen.add(set.id);
      const day = coveredTurns(log).find((day) =>
        turns[day]?.some((item) => (obj.swaps?.[item.ex_id] ?? swaps[item.ex_id] ?? item.ex_id) === ex.id),
      );
      if (day) {
        const k = key(day, ex.id);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      for (const zone of groups(ex)) {
        if (home.mode === 'fuerza' && home.unit !== 'min' && home.unit !== 'm') zone.state = 'work';
        else if (zone.state === 'pending') zone.state = 'active';
        let source = zone.sources.find((s) => s.name === ex.name && s.unit === home.unit);
        if (!source) {
          source = {
            name: ex.name,
            unit: home.unit,
            amount: 0,
            sets: 0,
            perSide: !!home.perSide,
            easy: 0,
            hard: 0,
          };
          zone.sources.push(source);
        }
        source.sets++;
        source.amount += set.reps;
        if (set.homeEffort === 'hard') source.hard++;
        if (set.homeEffort === 'easy') source.easy++;
      }
    }
  }
  // Objetivo de cumplimiento: series previstas por turno, sin compensar faltantes con extras.
  for (const [day, items] of Object.entries(turns)) {
    if (optional.has(day)) continue;
    const log = records.find((l) => coveredTurns(l).includes(day));
    for (const item of items) {
      const id = log?.log_obj.swaps?.[item.ex_id] ?? swaps[item.ex_id] ?? item.ex_id;
      const ex = exercises.get(id);
      if (!ex?.meta_obj.home) continue;
      const available = counts.get(key(day, id)) ?? 0;
      const done = Math.min(item.sets, available);
      counts.set(key(day, id), available - done);
      for (const zone of groups(ex)) {
        zone.target += item.sets;
        zone.done += done;
      }
    }
  }
  for (const zone of zones.values()) if (zone.target && zone.done === zone.target) zone.state = 'goal';
  return [...zones.values()];
}
