import type { Exercise, Plan, ExerciseMemory } from '@/types/contracts';
import {isStrength} from './units';

export function calibrationOptions(plan: Plan | null, map: Map<string,Exercise>, history: Record<string,ExerciseMemory>) {
  const used = new Set<string>();
  for (const week of Object.values(plan?.plan_obj.weeks ?? {}))
    for (const day of Object.values(week))
      for (const item of day) used.add(item.ex_id);
  const groups = new Set<string>();
  return [...map.values()].filter(ex => isStrength(ex.id) && ex.base_ratio > 0)
    .sort((a,b)=> Number(used.has(b.id))-Number(used.has(a.id)) ||
      Number(b.is_compound)-Number(a.is_compound) || a.name.localeCompare(b.name,'es'))
    .map(({id,name,step_kg,meta_obj})=>{
      const group = Object.entries(meta_obj.muscles).find(([,w])=>w===1)?.[0];
      const known = Boolean(history[id]?.samples.length);
      const suggested = Boolean(used.has(id) && !known && group && !groups.has(group) && groups.size < 4);
      if (suggested && group) groups.add(group);
      return {id,name,step_kg,suggested,known,inPlan:used.has(id)};
    }).sort((a,b)=>Number(b.suggested)-Number(a.suggested));
}
