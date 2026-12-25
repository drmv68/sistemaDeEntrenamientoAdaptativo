import { isStrength } from './units';
import type { SessionLog } from '@/types/contracts';

export function weeklySets(
  logs: readonly SessionLog[],
  week: number,
  closingId?: string,
  includeOpen = false,
) {
  const totals: Record<string, number> = {};
  for (const log of logs) {
    if (
      log.week_num !== week ||
      (log.id !== closingId && (log.log_obj.pending_close || (!includeOpen && !log.closed_at)))
    )
      continue;
    for (const s of log.log_obj.sets)
      if (
        s.confirmed !== false &&
        (!log.log_obj.retroactive || log.log_obj.confirmed?.includes(s.ex_id)) &&
        isStrength(s.ex_id)
      )
        totals[s.ex_id] = (totals[s.ex_id] ?? 0) + 1;
  }
  return totals;
}
import { DEFAULT_PRIORITY, INDIRECT_WEIGHT, VOLUME_TARGETS } from '@/config/constants';
import { MUSCLE_IDS } from '@/config/muscles';
import type { Exercise, MuscleId, MuscleVolume, Plan, Priority } from '@/types/contracts';
import { BaseEngine } from './BaseEngine';
import { clamp, roundTo } from './math';

export interface VolumeMatrixConfig {
  exercises: readonly Exercise[];
  priority?: Partial<Record<MuscleId, Priority>>;
}

type SparseEntry = readonly [MuscleId, 1 | 0.5];

export class VolumeMatrixEngine extends BaseEngine<
  VolumeMatrixConfig,
  Record<string, number>,
  MuscleVolume[]
> {
  private getMatrix(): Map<string, SparseEntry[]> {
    // Reutiliza cache interna vía clave fija, construida una sola vez por instancia
    const key = '__matrix__';
    const map = new Map<string, SparseEntry[]>();
    for (const ex of this.cfg.exercises) {
      if (ex.meta_obj.home && ex.meta_obj.home.mode !== 'fuerza') continue;
      const entries: SparseEntry[] = [];
      for (const [m, w] of Object.entries(ex.meta_obj.muscles) as [MuscleId, 1 | 0.5 | undefined][]) {
        if (w === 1 || w === 0.5) entries.push([m, w]);
      }
      map.set(ex.id, entries);
    }
    void key;
    return map;
  }

  private matrixCache: Map<string, SparseEntry[]> | null = null;

  private sparse(): Map<string, SparseEntry[]> {
    if (!this.matrixCache) this.matrixCache = this.getMatrix();
    return this.matrixCache;
  }

  compute(setsByEx: Record<string, number>): MuscleVolume[] {
    const mat = this.sparse();
    const direct = new Map<MuscleId, number>();
    const indirect = new Map<MuscleId, number>();

    for (const [exId, sets] of Object.entries(setsByEx)) {
      if (sets <= 0) continue;
      const weights = mat.get(exId);
      if (!weights) continue;
      for (const [muscle, w] of weights) {
        if (w === 1) {
          direct.set(muscle, (direct.get(muscle) ?? 0) + sets);
        } else {
          indirect.set(muscle, (indirect.get(muscle) ?? 0) + sets);
        }
      }
    }

    const priorityMap = this.cfg.priority ?? {};
    return MUSCLE_IDS.map((muscle) => {
      const d = direct.get(muscle) ?? 0;
      const ind = indirect.get(muscle) ?? 0;
      const frac = roundTo(d + INDIRECT_WEIGHT * ind, 0.1);
      const prio = priorityMap[muscle] ?? DEFAULT_PRIORITY;
      const target = VOLUME_TARGETS[prio];
      const alert: MuscleVolume['alert'] = frac < target.min ? 'low' : frac > target.alert ? 'high' : 'ok';

      return {
        muscle,
        direct: d,
        indirect: ind,
        fractional: frac,
        target_min: target.min,
        target_max: target.max,
        heat: roundTo(clamp(frac / target.max, 0, 1), 0.01),
        alert,
      };
    });
  }

  planWeekVolume(plan: Plan, week: number): MuscleVolume[] {
    const weekDays = plan.plan_obj.weeks[String(week)] ?? {};
    const setsByEx: Record<string, number> = {};
    for (const items of Object.values(weekDays)) {
      for (const item of items) {
        setsByEx[item.ex_id] = (setsByEx[item.ex_id] ?? 0) + item.sets;
      }
    }
    return this.compute(setsByEx);
  }

  override dispose(): void {
    this.matrixCache = null;
    super.dispose();
  }
}
