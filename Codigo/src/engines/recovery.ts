import type { Exercise, ExerciseMemory, CheckIn, Plan, SessionLog, SessionItemDTO, MuscleId } from '@/types/contracts';
import { validPain } from './evidence';
import { daysApart } from './returnPlan';
import { roundTo } from './math';

// Se deriva de las series del turno actual, incluso al deshacer o recuperar el modo offline.
export function trainedMuscles(items: readonly Pick<SessionItemDTO, 'chip' | 'done'>[]) {
  const trained = new Set<MuscleId>();
  for (const item of items) if (item.done.length > 0) trained.add(item.chip);
  return trained;
}

export function warmup(kg: number, step: number) {
  if (!Number.isFinite(kg) || !Number.isFinite(step) || kg <= 0 || step <= 0) return [];
  const used = new Set<number>();
  return [40, 60, 80].flatMap((percent) => {
    const load = roundTo((kg * percent) / 100, step);
    if (load <= 0 || load >= kg || used.has(load)) return [];
    used.add(load);
    return [{ percent, load }];
  });
}

export function recoveryLight(check?: CheckIn) {
  if (!check) return null;
  const reasons = [];
  if (check.sleep_h < 7) reasons.push('Dormiste menos de 7 horas');
  if (check.energy < 4) reasons.push('Energía algo baja');
  if (!validPain(check.pain)) reasons.push('Molestias sin evaluar');
  else if (check.pain > 1) reasons.push('Reportaste molestias');
  return {
    color: validPain(check.pain) && check.pain > 1 ? 'red' : reasons.length ? 'amber' : 'green',
    reasons,
  };
}

// El horario de un día doble no convierte automáticamente el turno PM en opcional.
export function optionalAfternoon(plan: Plan, keys: string[]) {
  const explicit = plan.plan_obj.optional_turns;
  if (explicit) return keys.find((key) => explicit.includes(key));
  // Respaldo para versiones sin declaración en META.
  if (keys.length < 2) return undefined;
  const days: Record<string, string> = {
    lun: 'lunes',
    mar: 'martes',
    mie: 'miércoles',
    jue: 'jueves',
    vie: 'viernes',
    sab: 'sábado',
    dom: 'domingo',
  };
  const text = (plan.plan_obj.description ?? '').toLowerCase();
  return keys.find((key) => {
    if (!key.endsWith('_pm')) return false;
    const day = days[key.split('_')[0]!];
    if (!day) return false;
    const at = text.lastIndexOf(day);
    if (at < 0) return false;
    const clause = text
      .slice(at + day.length)
      .split(/lunes|martes|miércoles|jueves|viernes|sábado|domingo|[.;·]/)[0]!;
    return /\b(pm|tarde)\s+opcional\b/.test(clause);
  });
}

export function wasDeload(log: SessionLog, weeks: number[]) {
  const prior = log.log_obj.prior;
  return (
    weeks.includes(log.week_num) ||
    log.log_obj.deload === true ||
    Boolean(prior?.flag && (!prior.until || log.session_date <= prior.until))
  );
}

// Una señal de un ejercicio protege su zona principal y los movimientos que la comparten.
export function sensitiveZones(map: Record<string, ExerciseMemory>, catalog: Map<string, Exercise>, date:string) {
  const zones = new Set<MuscleId>();
  for (const [id,m] of Object.entries(map)) {
    const ex = catalog.get(id);
    if (!ex || ex.meta_obj.home || m.updated > date) continue;
    const pain = validPain(m.last_pain) && m.last_pain >= 2;
    const age = daysApart(m.updated,date);
    if (age > (m.recoveryDays ?? 2) || (!pain && (m.last_complete === false || m.drops_in_row < 1))) continue;
    for(const [muscle,w] of Object.entries(ex.meta_obj.muscles)) if(w===1) zones.add(muscle as MuscleId);
  }
  return zones;
}
