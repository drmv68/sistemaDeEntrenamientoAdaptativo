import { recordResponse, repeatAfterMisses } from './repFeedback';
import { forecast, learnSession } from './strengthShadow';
import {
  DELOAD_RIR_PLUS,
  DELOAD_SET_FACTOR,
  DROP_TOLERANCE,
  DROPS_FOR_DELOAD,
  EWMA_ALPHA,
  E1RM_REP_CAP,
  GOAL_PROFILES,
  PAIN_LOAD_CUT,
  PAIN_SHIFT_REPS,
  PAIN_STOP,
  PROJECTION_WEEKS,
  SAMPLES_MAX,
  SLOPE_WINDOW,
  TECH_CONSOLIDATE,
  TECH_MIN_PROGRESS,
  WEEK_DROPS_FOR_DELOAD,
} from '@/config/constants';
import { COPY } from '@/config/copy';
import type {
  ExerciseMemory,
  Level,
  PlanGoal,
  PlanItem,
  Prediction,
  PredictionAction,
  SetLog,
} from '@/types/contracts';
import { daysApart } from './returnPlan';
import { trainingContext, known, ratings, validPain, validTech, validateTrainingEvidence } from './evidence';
import { BaseEngine } from './BaseEngine';
import { EffortInferenceEngine } from './EffortInferenceEngine';
import { addDays, clamp, epley, linearSlope, loadFor, repsFor, roundTo, sd, weeksBetween } from './math';
import { learnStep, nextLoad, recentAttempts, smallerStepHint } from './progression';
import { isStrength } from './units';

export interface AdaptiveConfig {
  level?: Level;
  goal?: PlanGoal;
  today: string;
}

export interface AdaptiveInput {
  item: PlanItem;
  memory?: ExerciseMemory;
  baselineKg: number;
  is_deload: boolean;
  step_kg: number;
  substitutes: string[];
}

// El esfuerzo declarado tiene prioridad. Ajustar solo series comparables, en orden de ejecución.
export function seriesEfforts(sets: readonly SetLog[], inferredLast: number) {
  const last = sets.at(-1);
  if (!last) return [];
  let start = sets.length - 1;
  while (start > 0 && sets[start - 1]!.kg === last.kg) start--;
  const base = last.effort_reported ? last.rir : inferredLast;
  return sets.map((s, i) =>
    s.effort_reported
      ? s.rir
      : i >= start && s.reps > last.reps
        ? clamp(base + 0.5 * (sets.length - 1 - i), 0, 4)
        : base,
  );
}

export class AdaptiveEngine extends BaseEngine<AdaptiveConfig, AdaptiveInput, Prediction> {
  readonly effort = new EffortInferenceEngine();
  override dispose() {
    this.effort.dispose();
    super.dispose();
  }
  compute(input: AdaptiveInput): Prediction {
    return this.predict(input.item, input.memory, input.baselineKg, {
      is_deload: input.is_deload,
      step_kg: input.step_kg,
      substitutes: input.substitutes,
    });
  }

  updateMemory(
    prev: ExerciseMemory | undefined,
    sets: readonly SetLog[],
    date = this.cfg.today,
    expectedSets?: number,
    technique: PlanItem['technique'] = 'normal',
    planItem?: PlanItem,
    proposedKg?: number,
    proposedReps?: number,
    protectedDay = false,
  ): ExerciseMemory | undefined {
    const valid = sets.filter(validateTrainingEvidence).sort((a, b) => a.set_idx - b.set_idx);
    if (valid.length === 0) return prev;

    const last = valid[valid.length - 1]!;
    if (prev && date < prev.updated) return prev;
    const dropSet = technique === 'drop_set';
    const consistentLoad = valid.every((s, i) =>
      dropSet ? i === 0 || s.kg <= valid[i - 1]!.kg : s.kg === last.kg,
    );
    const incomplete = expectedSets !== undefined && (!consistentLoad || valid.length !== expectedSets ||
      sets.length !== valid.length || valid.some((s,i) => s.set_idx !== i+1));
    const context = planItem ? trainingContext(planItem) : undefined;
    const comparable = prev && prev.updated < date && !prev.calibration && prev.last_complete !== false &&
      prev.context === context && daysApart(prev.updated,date) <= 7;
    if (prev && !comparable) prev = {...prev,ceiling:undefined,watchTop:undefined,stagnant_sessions:0,surplus:undefined};


    // Inferencia matemática automática de RIR cuando el usuario no declaró esfuerzo manual

    const syntheticItem: PlanItem = planItem ?? {
      order: 1,
      ex_id: last.ex_id,
      sets: expectedSets ?? valid.length,
      rep_min: 8,
      rep_max: 12,
      rir: last.rir,
      rest_s: 120,
      tempo: null,
      technique,
    };
    const reserve = Math.max(syntheticItem.rir, GOAL_PROFILES[this.cfg.goal ?? 'muscle'].rir_floor);
    const inferred = this.effort.compute({
      sets: valid,
      prev,
      item: {
        ...syntheticItem,
        rir: reserve,
      },
    });

    const efforts = seriesEfforts(valid, inferred.inferred_rir);
    const sessionE1rm = Math.max(...valid.map((s, i) => epley(s.kg, s.reps, efforts[i])));
    if (!Number.isFinite(sessionE1rm)) return prev;
    // La primera cifra extrema se conserva como candidata sin inventar muestras.
    const empty = !prev || prev.provisional || (prev.samples.length === 0 && !!prev.pending_jump);
    const pending = prev?.pending_jump;
    const repeat =
      pending &&
      valid.length === expectedSets &&
      valid.every(
        (s, i) =>
          s.confirmed === true &&
          s.set_idx === i + 1 &&
          (technique === 'drop_set' ? s.kg <= valid[0]!.kg : s.kg === valid[0]!.kg),
      ) &&
      pending.date < date &&
      pending.date >= addDays(date, -28) &&
      Math.abs(valid[0]!.kg - pending.kg) <= pending.kg * 0.1 &&
      Math.abs(sessionE1rm - pending.estimate) <= pending.estimate * 0.1;
    const extremeReps = valid.some((s) => s.reps > Math.max(30, 2 * syntheticItem.rep_max));
    if (
      empty &&
      !repeat &&
      known(proposedKg) &&
      proposedKg > 0 &&
      (valid.some((s) => s.kg > Math.max(proposedKg * 3, proposedKg + 30)) || extremeReps)
    ) {
      const { maxPain, minTech } = ratings(valid);
      return {
        e1rm: 0,
        ewma: 0,
        sd: 0,
        slope: 0,
        samples: [],
        last_kg: proposedKg,
        last_reps: [],
        last_rir: syntheticItem.rir,
        last_pain: maxPain ?? prev?.last_pain ?? null,
        last_tech: minTech,
        drops_in_row: 0,
        updated: date,
        pending_jump: { date, kg: valid[0]!.kg, estimate: sessionE1rm },
      };
    }
    // Otra máquina o variante unilateral: exigir dos jornadas comparables.
    // Una serie ligera aislada o un drop set no invalidan la marca principal.
    const abruptDrop = prev && !prev.provisional && sessionE1rm < 0.65 * prev.ewma &&
      valid.every(s => s.kg < 0.65 * prev.last_kg);
    if (
      prev &&
      !prev.provisional && prev.ewma > 0 &&
      prev.last_kg > 0 &&
      (abruptDrop || sessionE1rm > 1.65 * prev.ewma || valid.some((s) => s.kg > prev.last_kg * 1.5) || extremeReps)
    ) {
      if (!repeat) {
        const { maxPain } = ratings(valid);
        return {
          ...prev,
          watchTop: undefined,
          ceiling: undefined,
          ...(known(maxPain) && maxPain >= 2 ? { last_pain: maxPain, pain_guard: 2 } : {}),
          pending_jump: { date, kg: valid[0]!.kg, estimate: sessionE1rm },
        };
      }
    }
    const ewma = incomplete && prev ? prev.ewma : prev && !empty && !prev.provisional ? EWMA_ALPHA * sessionE1rm + (1 - EWMA_ALPHA) * prev.ewma : sessionE1rm;

    const samples = [...(prev?.samples ?? []), { date, ...(incomplete ? {partial:true} : {}), e1rm: roundTo(sessionE1rm, 0.01) }].slice(
      -SAMPLES_MAX,
    );

    const win = [...new Map(samples.filter(s => !s.partial && !s.test)
      .map(s => [s.date,s])).values()].slice(-SLOPE_WINDOW);
    const slope =
      win.length >= 2 && win[0]
        ? linearSlope(win.map((s) => ({ x: weeksBetween(win[0]!.date, s.date), y: s.e1rm })))
        : 0;

    const sdVal = sd(win.map((s) => s.e1rm));
    const dropped =
      prev && !incomplete && !prev.provisional && (comparable || !planItem) ? sessionE1rm < prev.ewma * DROP_TOLERANCE : false;
    // Solo el tiempo observado hasta recuperar la referencia ajusta la ventana local.
    const { maxPain, minTech } = ratings(valid);
    const recovered = comparable && prev && prev.drops_in_row > 0 && !incomplete &&
      daysApart(prev.updated,date) <= 3 && sessionE1rm >= prev.ewma && !(known(maxPain) && maxPain >= 2);
    const recoveryDays = recovered && prev
      ? clamp(Math.round(0.4 * (prev.recoveryDays ?? 2) + 0.6 * daysApart(prev.updated,date)),1,3)
      : prev?.recoveryDays;
    const dropsInRow = incomplete ? prev?.drops_in_row ?? 0 : dropped ? (prev?.drops_in_row ?? 0) + 1 : 0;

    const clean = !incomplete && known(maxPain) && maxPain <= 1 && known(minTech) && minTech >= TECH_MIN_PROGRESS;

    // Solo cuentan cierres comparables. Una corrección parte de la memoria anterior al cierre.
    const ceiling =
      planItem &&
      technique === 'normal' &&
      consistentLoad &&
      valid.length === expectedSets &&
      clean &&
      valid.every((s) => s.reps >= planItem.rep_max)
        ? {
            reps: planItem.rep_max,
            sets: valid.length,
            count:
              prev?.ceiling?.reps === planItem.rep_max &&
              prev.ceiling.sets === valid.length &&
              prev.last_kg === last.kg
                ? 2
                : 1,
          }
        : undefined;

    // Un día repetido o incompleto no consume la protección. El silencio no significa dolor cero.
    const priorGuard = prev?.pain_guard ?? (validPain(prev?.last_pain) && prev.last_pain >= 2 ? 2 : 0);
    const completeDay =
      !incomplete && prev &&
      prev.updated < date &&
      valid.length === expectedSets &&
      valid.length === sets.length &&
      valid.every((s, i) => s.confirmed && s.set_idx === i + 1);
    const painGuard =
      known(maxPain) && maxPain >= 2 ? 2 : Math.max(0, priorGuard - (completeDay ? 1 : 0));

    // watchTop conserva su clave histórica y admite también series web confirmadas.
    const limited = technique === 'normal' &&
      (protectedDay || valid.some(s => s.effort_reported && s.rir < reserve));
    const watched = !incomplete && !limited &&
      planItem &&
      valid.length === expectedSets &&
      valid.length === sets.length &&
      consistentLoad &&
      !dropped &&
      valid.every(
        (s, i) =>
          s.set_idx === i + 1 &&
          (s.source === 'watch' || s.source === 'web') &&
          s.confirmed === true &&
          (s.pain === null || (validPain(s.pain) && s.pain <= 1)) &&
          (s.tech === null || (validTech(s.tech) && s.tech >= TECH_MIN_PROGRESS)) &&
          ((i > 0 && technique !== 'normal') || s.reps >= planItem.rep_max),
      );
    const sameTop = watched && prev?.watchTop?.technique === technique &&
      prev.watchTop.sets === valid.length && prev.watchTop.reps === planItem.rep_max &&
      prev.last_kg === valid[0]!.kg && prev.updated < date;
    // Sin valoración basta el cumplimiento repetido. Una molestia explícita en cualquier
    // serie anula la extensión, incluso si las demás no tienen valoración.
    const canExtend = watched && technique === 'normal' && !priorGuard &&
      valid.every(s => s.pain === null || s.pain === 0);
    const watchTop = watched ? {
      sets: valid.length, reps: planItem.rep_max, technique, count: sameTop ? 2 : 1,
      bridgeDays: canExtend ? (sameTop && prev?.watchTop?.bridgeDays ? 2 : 1) : 0,
    } : undefined;

    const measurable = !incomplete && technique === 'normal' && proposedReps && proposedKg === last.kg &&
      !painGuard && valid.every(s => s.confirmed === true && (s.pain === null || s.pain === 0) &&
        (s.tech === null || (validTech(s.tech) && s.tech >= TECH_MIN_PROGRESS)));
    const margin = measurable ? Math.min(...valid.map(s => s.reps)) - proposedReps : 0;
    // Una sesión parcial o protegida no une fallos separados en una racha.
    const previousModel = prev?.context && prev.context !== context ? undefined : prev?.shadow;
    const priorModel = previousModel && (prev?.last_complete === false || previousModel.date !== prev?.updated)
      ? {...previousModel,work:undefined} : previousModel;
    const priorMargin = comparable && prev?.last_kg === last.kg ? prev.surplus ?? 0 : 0;
    const stagnant =
      prev && comparable && clean && prev.last_kg === last.kg &&
      valid.every((s,i) => s.reps <= (prev?.last_reps[i] ?? 0)) &&
      (!last.effort_reported || !prev.effort_reported || last.rir <= prev.last_rir) &&
      Math.abs(sessionE1rm - prev.ewma) <= prev.ewma * 0.015
        ? (prev.stagnant_sessions ?? 0) + 1
        : 0;

    return {
      recoveryDays,
      context: incomplete ? prev?.context : context,
      provisional: incomplete && (!prev || !!prev.provisional),
      // Cumplir exactamente no demuestra un máximo. Solo premiar margen observado.
      surplus: measurable ? 0.5 * priorMargin + 0.5 * clamp(margin,-2,2) : undefined,
      exceededTwice: margin > 0 && priorMargin > 0 && !!prev?.exceeded,
      exceeded: margin > 0,
      shadow: incomplete ? prev?.shadow : learnSession(
        priorModel,
        date,valid,expectedSets,proposedKg,proposedReps,technique === 'normal'),
      e1rm: incomplete && prev ? prev.e1rm : roundTo(sessionE1rm, 0.01),
      ewma: roundTo(ewma, 0.01),
      slope: incomplete && prev ? prev.slope : roundTo(slope, 0.01),
      sd: incomplete && prev ? prev.sd : roundTo(sdVal, 0.01),
      effort_reported: last.effort_reported,
      last_kg: incomplete && prev ? prev.last_kg : dropSet ? valid[0]!.kg : last.kg,
      last_complete: !incomplete && valid.length >= (expectedSets ?? 1) && consistentLoad,
      last_reps: valid.map((s) => s.reps),
      last_rir: last.effort_reported === true ? last.rir : inferred.inferred_rir,
      inferred_rir: inferred.inferred_rir,
      learned_rir: incomplete ? prev?.learned_rir : inferred.learned_rir,
      stagnant_sessions: stagnant,
      ceiling,
      watchTop,
      responses: recordResponse(incomplete || prev?.context === context ? prev : undefined,
        date, valid, proposedKg, proposedReps, !!planItem && technique === 'normal' && !incomplete && !protectedDay),
      ...learnStep(incomplete || prev?.context === context ? prev : undefined, {
        item:planItem, sets:valid, date, comparable:!!comparable && !incomplete && !protectedDay,
        proposedKg, proposedReps,
      }),
      limitedTop: limited && valid.every(s => s.reps >= syntheticItem.rep_max)
        ? true : undefined,
      intervals: prev?.intervals,
      pain_guard: painGuard,
      last_pain: maxPain,
      last_tech: minTech,
      drops_in_row: dropsInRow,
      samples,
      updated: date,
    };
  }

  predict(
    item: PlanItem,
    mem: ExerciseMemory | undefined,
    baselineKg: number,
    ctx: {
      returning?: boolean;
      painRange?: boolean;
      scheduled?: boolean;
      is_deload: boolean;
      step_kg: number;
      substitutes: string[];
    },
  ): Prediction {
    const { is_deload, step_kg, substitutes } = ctx;
    const goal = this.cfg.goal ?? 'muscle';
    const profile = GOAL_PROFILES[goal];
    const targetRir = Math.max(item.rir, profile.rir_floor);

    const lightSets =
      is_deload && !ctx.scheduled ? Math.max(1, Math.round(item.sets * DELOAD_SET_FACTOR)) : item.sets;
    const lightRir = targetRir + (is_deload && !ctx.scheduled ? DELOAD_RIR_PLUS : 0);
    const make = (
      action: PredictionAction,
      kg: number,
      reps: number,
      sets = item.sets,
      rir = targetRir,
      swap_to?: string,
      reasonOverride?: string,
    ): Prediction => ({
      kg,
      reps,
      sets,
      rir,
      action,
      reason_simple: reasonOverride ?? COPY.reason[action],
      ...(swap_to ? { swap_to } : {}),
    });

    if (!isStrength(item.ex_id))
      return {
        ...make('hold', 0, item.rep_min),
        rir: 0,
        reason_simple: 'Registra la distancia o el tiempo real.',
      };

    // Dolor normalizado (0..3; >3 se ignora como dato anómalo)
    const pain = mem && validPain(mem.last_pain) ? mem.last_pain : null;

    // El Excel ya prescribe el volumen y esfuerzo de la semana ligera.
    if (ctx.scheduled && (pain === null || pain < PAIN_SHIFT_REPS))
      return make(
        'deload',
        mem?.last_kg && mem.last_reps.length ? Math.min(mem.last_kg, baselineKg) : baselineKg,
        item.rep_min,
      );

    const gap = mem ? daysApart(mem.updated, this.cfg.today) : 0;
    if (!is_deload && (pain === null || pain < PAIN_SHIFT_REPS) && (ctx.returning || gap > 7)) {
      // Reducción provisional acotada. No descontar otra vez dentro de la semana de regreso.
      const factor = gap > 7 ? Math.max(0.75, 0.95 - (gap - 8) * 0.0025) : 1;
      const base = mem?.last_kg ? Math.min(mem.last_kg, baselineKg) : baselineKg;
      const kg = Math.min(base, Math.max(step_kg, roundTo(base * factor, step_kg)));
      return make(
        'hold',
        kg,
        item.rep_min,
        item.sets,
        Math.max(2, targetRir),
        undefined,
        'Volvemos poco a poco después de la pausa. Deja al menos dos repeticiones en reserva.',
      );
    }

    // 1. Sin historial previo -> estimación inicial (usa memoria global e1RM si existe de otro plan)
    if (!mem || (mem.last_reps.length === 0 && (pain === null || pain < PAIN_SHIFT_REPS))) {
      return is_deload
        ? make(
            'deload',
            baselineKg,
            item.rep_min,
            Math.max(1, Math.round(item.sets * DELOAD_SET_FACTOR)),
            targetRir + DELOAD_RIR_PLUS,
          )
        : make('new', baselineKg, item.rep_min);
    }

    // 2. Dolor nivel 3 -> bajar 10% y recomendar sustituto (cuidado articular fuerte)
    if (known(pain) && pain >= PAIN_STOP) {
      const cutKg = Math.min(mem.last_kg, Math.max(step_kg, roundTo(Math.floor(mem.last_kg * (1 - PAIN_LOAD_CUT) / step_kg) * step_kg, step_kg)));
      return make(
        'cut_pain',
        cutKg,
        item.rep_min,
        lightSets,
        Math.max(lightRir, 2),
        substitutes[0],
        'Reportaste dolor fuerte. Si persiste, detén este movimiento.',
      );
    }

    // 3. Dolor nivel 2 -> ajustar a rango más seguro (+2 reps con peso equivalente por Epley)
    if (pain === PAIN_SHIFT_REPS) {
      const saferReps = ctx.painRange || ctx.scheduled ? item.rep_min : Math.min(30, item.rep_min + 2);
      // Respetar los saltos disponibles incluso si redondear al más cercano mantendría la carga.
      const lower = Math.floor((mem.last_kg - 1e-6) / step_kg) * step_kg;
      const estimate =
        mem.ewma > 0 ? loadFor(mem.ewma, saferReps, Math.max(targetRir, 2)) : mem.last_kg * 0.92;
      const eqKg =
        lower > 0 ? roundTo(Math.max(step_kg, Math.min(lower, estimate)), step_kg) : mem.last_kg;
      return make(
        'consolidate',
        eqKg,
        lower > 0 ? saferReps : item.rep_min,
        lightSets,
        Math.max(lightRir, 2),
        undefined,
        lower > 0
          ? 'Molestia moderada. Se ha reducido la carga.'
          : 'Ya estás en el peso mínimo. Omite el ejercicio si hay molestias.',
      );
    }

    if (mem.pending_jump && !is_deload && mem.pending_jump.kg < mem.last_kg &&
        mem.pending_jump.estimate < mem.ewma)
      return make('hold', mem.pending_jump.kg, item.rep_min, item.sets, targetRir, undefined,
        'La última carga fue mucho menor. Comprueba la máquina y ajusta el peso antes de empezar.');
    if (mem.pending_jump && !is_deload)
      return make(
        'hold',
        mem.last_kg,
        item.rep_min,
        item.sets,
        targetRir,
        undefined,
        'Tu última marca fue muy distinta. Conservamos la carga anterior hasta confirmar el cambio.',
      );

    // 4. Semana de descarga -> mantener carga, recortar series y subir RIR
    if (is_deload) {
      const deloadSets = Math.max(1, Math.round(item.sets * DELOAD_SET_FACTOR));
      return make('deload', mem.last_kg, item.rep_min, deloadSets, targetRir + DELOAD_RIR_PLUS);
    }

    if (known(mem.pain_guard) && mem.pain_guard > 0) {
      return make(
        'hold',
        mem.last_kg,
        item.rep_min,
        item.sets,
        Math.max(targetRir, 2),
        undefined,
        'Mantenemos la carga por la molestia reciente. Si persiste, omite el ejercicio.',
      );
    }

    if (mem.context && mem.context !== trainingContext(item))
      return make('hold', Math.min(mem.last_kg, baselineKg), item.rep_min, item.sets, targetRir,
        undefined, 'Cambió la rutina. Ajusté la referencia con tu fuerza anterior.');
    // Técnicas de densidad: progresar solo con la serie de activación (S1)
    const evalReps = item.technique === 'normal' ? mem.last_reps : mem.last_reps.slice(0, 1);
    const effectiveRir =
      mem.effort_reported === true ? mem.last_rir : (mem.inferred_rir ?? mem.last_rir);

    if (!(mem.last_complete ?? mem.last_reps.length >= item.sets)) {
      return make('hold', mem.last_kg, item.rep_min);
    }

    // Una estimación de esfuerzo puede infraestimar la reserva. Nunca sustituir un dato declarado.
    const atTop = evalReps.every((r) => r >= item.rep_max);
    // El mínimo es un número entero de repeticiones. Un salto grande exige respaldo completo.
    const observed = epley(mem.last_kg, Math.min(...evalReps), effectiveRir);
    const model = mem.shadow?.date === mem.updated && mem.shadow.work?.kg === mem.last_kg && item.technique==='normal'
      ? forecast(mem.shadow,this.cfg.today) : undefined;
    // El pronóstico puede moderar la subida, nunca acreditar una marca no realizada.
    const capacity = model ? Math.min(observed,Math.exp(model.x)) : observed;
    if (model?.work?.misses && !atTop && model.work.kg === mem.last_kg) {
      const repeat = model.work.misses >= 2;
      const lower = Math.floor((mem.last_kg - 1e-6) / step_kg) * step_kg;
      const reduce = repeat && lower>0 && model.work.reps < item.rep_min;
      return make('consolidate', reduce ? roundTo(lower,step_kg) : mem.last_kg,
        Math.max(item.rep_min,Math.min(item.rep_max,model.work.reps)),item.sets,targetRir,undefined,
        reduce ? 'En dos sesiones costó llegar al mínimo. Bajamos un paso.' :
          'La última meta quedó alta. Hoy partimos de las repeticiones que completaste.');
    }
    const completed = Math.min(...evalReps);
    const allowIncrease = atTop && !mem.limitedTop;
    const { stepMiss, extraMiss } = recentAttempts(mem, this.cfg.today);
    // Según cuánto faltó para el mínimo, exigir una o dos repeticiones más antes del mismo salto.
    const retryBlocked = (kg: number) => stepMiss && stepMiss.from === mem.last_kg && kg >= stepMiss.to &&
      completed < stepMiss.before + Math.min(2, stepMiss.shortBy);
    const supports = (kg: number) => !retryBlocked(kg) && (item.rep_min === 1 || kg > mem.last_kg * 1.10
      ? capacity >= epley(kg, item.rep_min, targetRir)
      : Math.round(repsFor(capacity, kg) - targetRir) >= item.rep_min);

    // Si la repetición adicional no salió en todas las series, consolidar antes de reintentar.
    if (allowIncrease && model?.work?.misses && model.work.target > item.rep_max)
      return make('consolidate', mem.last_kg, item.rep_max, item.sets, targetRir, undefined,
        'La repetición extra costó. Hoy repetimos el tope habitual con el mismo peso.');

    const intermediate = (kg: number, extend: boolean, confirmOnly = false): Prediction => {
      const limit = Math.min(item.rep_max + 2, E1RM_REP_CAP - targetRir);
      const recovering = extraMiss && extraMiss.kg === mem.last_kg && completed < extraMiss.target;
      if (extend && !recovering && !confirmOnly && effectiveRir > 0 && completed < limit) {
        return {
          ...make('reps_up', mem.last_kg, completed + 1),
          bridge: true,
          reason_simple: retryBlocked(kg)
            ? 'El último aumento costó. Antes de repetirlo, prueba una repetición más por serie.'
            : 'Antes de subir el peso, prueba una repetición más por serie si mantienes la técnica.',
        };
      }
      const reps = extend ? Math.max(item.rep_max, Math.min(completed, limit)) : item.rep_max;
      return {
        ...make('hold', mem.last_kg, reps),
        ...(reps > item.rep_max ? { bridge: true } : {}),
        reason_simple: recovering ? 'La repetición extra costó. Afianza las que ya lograste con este peso.'
          : confirmOnly ? 'Antes de subir el peso, repite la meta para confirmar la última marca.'
          : extend ? smallerStepHint(mem.last_kg, step_kg, supports)
          : 'Mantén el peso dentro del rango habitual del plan.',
      };
    };
    const top = mem.watchTop;
    if (
      allowIncrease &&
      top &&
      top.count >= 2 &&
      top.technique === item.technique &&
      top.sets === item.sets &&
      top.reps === item.rep_max &&
      mem.drops_in_row === 0 &&
      (mem.last_pain === null || (known(pain) && pain <= 1)) &&
      (mem.last_tech === null || (validTech(mem.last_tech) && mem.last_tech >= TECH_MIN_PROGRESS)) &&
      (mem.last_pain === null || mem.last_tech === null) &&
      (mem.effort_reported ? effectiveRir >= targetRir : effectiveRir >= Math.max(1, targetRir - 1))
    ) {
      const { kg, evidence } = nextLoad(
        mem,
        { ...item, rir: targetRir },
        step_kg,
        this.cfg.level ?? 'novato',
        true,
      );
      const supported = supports(kg);
      if (supported && (kg <= mem.last_kg * 1.10 || evidence.hits >= 2))
        return {
          ...make('up', kg, item.rep_min),
          evidence,
          reason_simple:
            'Completaste dos sesiones al máximo del rango. Prueba un paso más si mantienes la técnica.',
        };
      return intermediate(kg, item.technique === 'normal' && top.bridgeDays === 2 &&
        (pain === null || pain === 0), supported);
    }
    if (
      allowIncrease &&
      known(pain) &&
      pain <= 1 &&
      validTech(mem.last_tech) &&
      mem.last_tech >= TECH_MIN_PROGRESS
    ) {
      const repeated =
        mem.ceiling?.reps === item.rep_max && mem.ceiling.sets === item.sets && mem.ceiling.count >= 2;
      const first = nextLoad(mem,{...item,rir:targetRir},step_kg,this.cfg.level ?? 'novato',true);
      const large = first.kg > mem.last_kg * 1.10 || !supports(first.kg);
      if (large && mem.drops_in_row > 0) return make('hold', mem.last_kg, item.rep_max);
      const enough = effectiveRir >= targetRir;
      const close = mem.effort_reported === false && effectiveRir > 0 && effectiveRir >= targetRir - 1;
      const bridge =
        item.technique === 'normal' &&
        mem.last_reps.length === item.sets &&
        (large || repeated) &&
        (enough || close) &&
        mem.drops_in_row === 0;
      if (bridge && (large || !enough)) {
        const { kg, evidence } = first;
        if (supports(kg)) return { ...make('up', kg, item.rep_min), evidence };
        return intermediate(kg, pain === 0);
      }
      if (enough) {
        const { kg, evidence } = nextLoad(
          mem,
          { ...item, rir: targetRir },
          step_kg,
          this.cfg.level ?? 'novato',
        );
        if (supports(kg)) return { ...make('up', kg, item.rep_min), evidence };
        if (supports(first.kg)) return {...make('up',first.kg,item.rep_min), evidence:first.evidence};
        return make('hold',mem.last_kg,item.rep_max);
      }
    }

    // 6. No llegó al mínimo, agotamiento severo o técnica sucia -> consolidar
    if (
      Math.min(...evalReps) < item.rep_min ||
      (mem.effort_reported !== false && mem.last_rir < targetRir - 1) ||
      (mem.inferred_rir !== undefined && mem.inferred_rir === 0 && targetRir >= 2) ||
      (validTech(mem.last_tech) && mem.last_tech <= TECH_CONSOLIDATE)
    ) {
      return make('consolidate', mem.last_kg, item.rep_min);
    }

    if (atTop)
      return {
        ...make('hold', mem.last_kg, item.rep_max),
        reason_simple: 'Repite la meta con buena técnica y margen antes de subir el peso.',
      };
    // 7. En rango -> mantener peso e intentar +1 rep (dolor 1 se permite porque el cuerpo recupera solo)
    // Avanza respecto al trabajo total, sin extrapolar una primera serie excepcional.
    const total = evalReps.reduce((sum, reps) => sum + reps, 0);
    const extra = (!model || model.cusum < 1) && mem.exceeded && ((mem.surplus ?? 0) >= 1 && pain === 0 && validTech(mem.last_tech)
      || (mem.exceededTwice && (mem.surplus ?? 0) >= 0.75)) && effectiveRir >= targetRir &&
      item.technique === 'normal' && mem.drops_in_row === 0;
    const nextReps = Math.min(Math.floor(total / evalReps.length) + (extra ? 2 : 1), item.rep_max);
    if (item.technique === 'normal' && !extra && repeatAfterMisses(mem, nextReps))
      return make('consolidate', mem.last_kg, nextReps - 1, item.sets, targetRir, undefined,
        'Las dos últimas subidas costaron. Hoy repetimos la meta que completaste en todas las series.');
    if (extra && nextReps > Math.max(...evalReps))
      return make('reps_up',mem.last_kg,nextReps,item.sets,targetRir,undefined,
        COPY.coachPush);
    if ((mem.stagnant_sessions ?? 0) >= 3 && !atTop)
      return make('reps_up',mem.last_kg,nextReps,item.sets,targetRir,undefined,
        'Llevas varias sesiones en el mismo punto. Intenta una repetición más en la serie que más te cuesta.');
    if (nextReps <= Math.max(...evalReps))
      return make('reps_up', mem.last_kg, nextReps, item.sets, targetRir, undefined,
        'Mantén el peso e intenta completar ' + nextReps + ' repeticiones en cada serie, sin forzar la última.');
    return make('reps_up', mem.last_kg, nextReps);
  }

  project(mem: ExerciseMemory, weeksAhead = PROJECTION_WEEKS): { date: string; e1rm: number }[] {
    const slope = mem.slope;
    const out: { date: string; e1rm: number }[] = [];
    const anchor = mem.updated || this.cfg.today;
    for (let w = 1; w <= weeksAhead; w++) {
      out.push({
        date: addDays(anchor, w * 7),
        e1rm: roundTo(Math.max(0, mem.ewma + slope * w), 0.1),
      });
    }
    return out;
  }

  needsDeload(memories: readonly ExerciseMemory[], weekDrops: number): boolean {
    if (weekDrops >= WEEK_DROPS_FOR_DELOAD) return true;
    return memories.some((m) => m.drops_in_row >= DROPS_FOR_DELOAD);
  }
}
