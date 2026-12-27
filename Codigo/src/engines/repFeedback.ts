import type { ExerciseMemory, SetLog } from '@/types/contracts';
import { known, validTech } from './evidence';
import { TECH_MIN_PROGRESS } from '@/config/constants';
import { daysApart } from './returnPlan';
import { mean, roundTo } from './math';

// La serie más corta prueba el cumplimiento del objetivo, no la capacidad máxima.
export type Attempt = { date:string; kg:number; target:number; done:number };

export function recordResponse(previous: ExerciseMemory | undefined, date:string, sets:readonly SetLog[],
  kg:number | undefined, target:number | undefined, eligible:boolean): Attempt[] | undefined {
  const history = previous?.responses;
  if (!eligible || !known(kg) || !known(target) || target<=0 || !sets.length ||
      (previous && date<=previous.updated) || previous?.pending_jump || previous?.pain_guard ||
      !sets.every(s=>s.kg===kg && s.confirmed && !s.late_entry &&
        (s.source==='web' || s.source==='watch') && (s.pain===null || s.pain===0) &&
        (s.tech===null || (validTech(s.tech) && s.tech>=TECH_MIN_PROGRESS)))) return history;
  const attempt = {date,kg,target,done:Math.min(...sets.map(s=>s.reps))};
  return [...(history ?? []).filter(a=>a.date<date && daysApart(a.date,date)<=42).slice(-5),attempt];
}

export function responseStats(mem:ExerciseMemory) {
  const rows=mem.responses;
  const last=rows?.at(-1);
  if (!rows || !last) return;
  return {last, count:rows.length, met:rows.filter(a=>a.done>=a.target).length,
    shortfall:roundTo(mean(rows.map(a=>Math.max(0,a.target-a.done))),0.1)};
}

// Dos metas demasiado altas intercaladas con una recuperación. Una sola consolidación extra.
export function repeatAfterMisses(mem:ExerciseMemory, next:number) {
  const rows=mem.responses?.slice(-4);
  if (!rows || rows.length!==4 || rows.at(-1)?.date!==mem.updated) return false;
  return rows.every((a,i)=>a.kg===mem.last_kg && (!i || daysApart(rows[i-1]!.date,a.date)<=7) &&
    (i%2===0 ? a.target===next && a.done<next : a.done===a.target && a.done===next-1));
}
