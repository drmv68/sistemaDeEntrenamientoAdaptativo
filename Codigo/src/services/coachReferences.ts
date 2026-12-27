import { known, trainingContext } from '@/engines/evidence';
import { recentHomeMarks } from '@/engines/home';
import { daysApart } from '@/engines/returnPlan';
import { validBelief } from '@/engines/strengthShadow';
import { isStrength } from '@/engines/units';
import type { CoachReference, SessionItemDTO, UserState } from '@/types/contracts';

// Solo para la vista web. La receta del motor se congela por separado al marcar la primera serie.
export function withCoachReferences(items: SessionItemDTO[], state: UserState, date: string) {
  const history = items.some(i => i.home)
    ? [...(state.homeCarry ?? []), ...(state.recentTraining ?? [])] : [];
  function previous(i: SessionItemDTO): CoachReference | undefined {
    if (i.split) return;
    if (i.home) {
      const last = recentHomeMarks(i.home, i.ex_id, date, history)[0];
      if (!last || last.mark.light || last.mark.sets !== i.plan.sets || last.mark.tempo !== i.plan.tempo ||
          !Number.isInteger(last.mark.count) || last.mark.count < 1) return;
      return { date: last.date, low: last.mark.count };
    }

    const m = state.e1rm_map[i.ex_id];
    if (!isStrength(i.ex_id) || !m?.last_complete || m.pending_jump || m.calibration || m.provisional ||
        m.context !== trainingContext(i.plan) || !Number.isFinite(Date.parse(m.updated)) ||
        m.updated >= date || daysApart(m.updated, date) > 7 ||
        !known(m.last_kg) || m.last_kg <= 0 || m.last_reps.length !== i.plan.sets ||
        !m.last_reps.every(r => Number.isInteger(r) && r > 0)) return;
    const reps = i.plan.technique === 'normal' ? m.last_reps : m.last_reps.slice(0, 1);
    const low = Math.min(...reps), high = Math.max(...reps);
    // Solo hay margen medido cuando se usó el peso propuesto. No atribuir una meta
    // reconstruida, otra carga o el primer turno del mismo día a la última sesión.
    const work = validBelief(m.shadow) && m.shadow.date === m.updated ? m.shadow.work : undefined;
    const matched = known(m.surplus) && i.plan.technique === 'normal' && work?.kg === m.last_kg &&
      work.reps === low && m.samples.filter(s => s.date === m.updated).length === 1;
    return { date: m.updated, kg: m.last_kg, low, high: high === low ? undefined : high,
      target: matched ? work.target : undefined };
  }

  const attach = (i: SessionItemDTO) => ({ ...i, reference: previous(i) });
  return items.map(i => {
    if (!i.homeChoice) return attach(i);
    // Un cambio de chequeo puede alternar las dos variantes incluso sin conexión.
    const original = attach(i.homeChoice.original), next = attach(i.homeChoice.next);
    return { ...i, reference: (i.ex_id === original.ex_id ? original : next).reference,
      homeChoice: { original, next } };
  });
}
