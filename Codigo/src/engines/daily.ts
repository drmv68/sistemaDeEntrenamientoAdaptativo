import { homeDaily } from './home';
import { validTech } from './evidence';
import type { CheckIn, Prediction, SessionItemDTO } from '@/types/contracts';
import { ReadinessEngine } from './ReadinessEngine';
import { TECH_MIN_PROGRESS } from '@/config/constants';

// El motor de recuperación es puro y no guarda datos entre usuarios.
const readiness = new ReadinessEngine();

export function dailyState(check?: CheckIn) {
  if (!check) return 'normal';
  const { status } = readiness.compute({ checkin: check, perf: [] });
  if (status === 'tired') return 'protect';
  return status === 'fire' && check.pain === 0 ? 'push' : 'normal';
}

// Siempre partir de la propuesta original para que editar el chequeo no acumule ajustes.
export function dailyAdjustment(basis: NonNullable<SessionItemDTO['basis']>, check?: CheckIn): Prediction {
  const { base, lastKg, tech, limit } = basis;
  const mode = dailyState(check);
  if ((basis.local || mode === 'protect') && (base.action === 'reps_up' || base.action === 'up' || base.bridge)) {
    return {
      ...base, action:'hold', kg:lastKg, bridge:undefined, evidence:undefined,
      reps:Math.min(base.reps, limit, basis.lastReps ?? (base.bridge ? limit : base.reps)),
      rir:Math.min(5,base.rir + 1),
      reason_simple:check?.pain ? 'Si hay dolor, detén el movimiento. Hoy no aumentamos la exigencia.'
        : basis.local ? 'Damos margen a esta zona. Hoy mantenemos el esfuerzo controlado.'
        : 'Hoy mantenemos el peso y las repeticiones. Deja una repetición más en reserva.',
    };
  }
  if (base.bridge) {
    if (mode !== 'protect' && (!check || check.pain === 0)) return base;
    return {
      ...base,
      bridge: undefined,
      action: 'hold',
      reps: limit,
      reason_simple: 'Hoy mantenemos el rango habitual sin repeticiones extra.',
    };
  }
  if (mode === 'push' && validTech(tech) && tech >= TECH_MIN_PROGRESS && base.action === 'reps_up') {
    if (basis.extraRep && base.reps < limit) {
      return {
        ...base,
        reps: base.reps + 1,
        reason_simple:
          'Vienes en racha y superaste la meta con este peso. Prueba una repetición extra si mantienes la técnica.',
      };
    }
    return {
      ...base,
      reason_simple: 'Si mantienes la técnica, intenta llegar a ' + limit + ' repeticiones sin forzar.',
    };
  }
  return base;
}

// La tarjeta ya lleva las dos opciones resueltas. Editar el chequeo funciona también sin conexión.
export function chooseHome(i: SessionItemDTO, check?: CheckIn): SessionItemDTO {
  const protect = dailyState(check) === 'protect' || !!check?.pain;
  const selected = i.homeChoice ? (protect ? i.homeChoice.original : i.homeChoice.next) : i;
  if (!selected.homeBase) return i;
  return {...selected, homeChoice:i.homeChoice,
    prediction:homeDaily(selected.homeBase,selected.plan,protect,!!check && check.pain >= 2)};
}

export function refreshDaily(items: SessionItemDTO[], check: CheckIn) {
  if (items.some((i) => i.done.length)) return items;
  return items.map((i) => {
    if (i.homeBase) return chooseHome(i,check);
    if (!i.basis) return i;
    const prediction = dailyAdjustment(i.basis, check);
    return {
      ...i,
      prediction,
      layer2: { ...i.layer2, tech: i.layer2.tech.replace(/^RIR [\d.]+/, 'RIR ' + prediction.rir) },
    };
  });
}
