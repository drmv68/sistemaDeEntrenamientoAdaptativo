import type { Exercise } from '@/types/contracts';
import { isStrength } from './units';
import { MUSCLE_IDS } from '@/config/muscles';

export function pattern(ex: Exercise) {
  const name = (ex.id + ' ' + ex.name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('_',' ');
  return [/pullover|brazos rectos/, /jalon|dominada/, /remo/, /press|flexiones/, /apertura|pec deck/,
    /curl/, /extension/, /sentadilla|prensa|hack/, /peso muerto|bisagra/, /elevacion/]
    .findIndex(re => re.test(name));
}

// El plan tiene prioridad. Las alternativas por músculo solo sirven para este turno.
export function alternatives(original: string, catalog: Map<string, Exercise>, infer: boolean) {
  const ex = catalog.get(original);
  if (!ex) return [];
  const home = ex.meta_obj.home;
  const declared = new Set([original, ...ex.meta_obj.substitutes].filter(id => {
    const other = catalog.get(id)?.meta_obj.home;
    return home ? other?.unit === home.unit && !!other.perSide === !!home.perSide : !other;
  }));
  const options = [...declared].filter(id => catalog.has(id)).map(id => ({id,name:catalog.get(id)!.name}));
  if (home || !infer || !isStrength(original)) return options;
  const primary = MUSCLE_IDS.filter(m => ex.meta_obj.muscles[m] === 1);
  const kind = pattern(ex);
  const ranked = [];
  for (const candidate of catalog.values()) {
    if (candidate.meta_obj.home || declared.has(candidate.id) || !isStrength(candidate.id) || candidate.base_ratio <= 0 ||
        !primary.some(m => candidate.meta_obj.muscles[m] === 1)) continue;
    const score = Number(candidate.is_compound === ex.is_compound) +
      (kind >= 0 && pattern(candidate) === kind ? 2 : 0);
    ranked.push({candidate,score});
  }
  return [...options,...ranked.sort((a,b)=>b.score-a.score || a.candidate.id.localeCompare(b.candidate.id))
    .map(({candidate})=>({id:candidate.id,name:candidate.name,inferred:true}))];
}
