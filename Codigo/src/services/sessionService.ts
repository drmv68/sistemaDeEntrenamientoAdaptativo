import { withCoachReferences } from './coachReferences';
import { missingSets } from '@/lib/sessionCompletion';
import { familyProfile } from '@/lib/familyProfile';
import { messageCalendar } from './messages';
import { weekReview, type RestCoach } from '@/engines/weekReview';
import { movementSeconds, restStep } from '@/engines/pacing';
import { alternatives } from '@/engines/substitution';
import { cycleAt, currentOverride } from '@/engines/returnPlan';
import 'server-only';
import { validPain, validateTrainingEvidence } from '@/engines/evidence';
import { resolveSyncConflict } from '@/engines/WatchSyncEngine';
import { warmupFor, mergeWarmup, type Warmup } from '@/lib/warmup';
import { intervalsByExercise, medianInterval } from '@/engines/pacing';
import { strongRun, recordTurn, roomForExtra, turnEvidence } from '@/engines/streak';
import { dailyAdjustment, dailyState } from '@/engines/daily';
import { CHECKIN_DEFAULTS, DROP_TOLERANCE, EDIT_WINDOW_H, GOAL_PROFILES } from '@/config/constants';
import type { MuscleId } from '@/config/muscles';
import {
  AdaptiveEngine,
  seriesEfforts,
  BaselineEngine,
  PlainLanguageAdapter,
  ReadinessEngine,
  addDays,
} from '@/engines';
import type { ReadinessPerfSample } from '@/engines/ReadinessEngine';
import { prescribedEffort } from '@/engines/progression';
import { sensitiveZones, optionalAfternoon } from '@/engines/recovery';
import { weeklySummary } from '@/engines/summary';
import { chooseHome } from '@/engines/daily';
import { homePlan, homeMarks, homeDaily, unitNames } from '@/engines/home';
import { isStrength } from '@/engines/units';
import {
  dayLabelFor,
  mondayOfWeek,
  resolvedTurnsFor,
  todayBogota,
  type ResolvedTurn,
} from '@/lib/calendar';
import { belongs, catalog } from '@/lib/cycle';
import { AppError } from '@/lib/http';
import { planService } from '@/services/planService';
import { userRepo } from '@/services/userRepo';
import type {
  CheckIn,
  Exercise,
  ExerciseMemory,
  Plan,
  PlanGoal,
  PlanItem,
  PlanOverrideEntry,
  Readiness,
  SessionDTO,
  SessionItemDTO,
  SessionLog,
  SetLog,
  UserPlanOverrides,
  UserPublic,
} from '@/types/contracts';

function saveInferredEffort(sets: SetLog[], memory: ExerciseMemory) {
  const valid = sets.filter((s) => s.reps > 0 && s.kg > 0).sort((a, b) => a.set_idx - b.set_idx);
  const efforts = seriesEfforts(valid, memory.inferred_rir ?? memory.last_rir);
  valid.forEach((s, i) => {
    if (s.effort_reported !== true) s.inferred_rir = efforts[i];
  });
}

function primaryMuscle(ex: Exercise): MuscleId {
  const entries = Object.entries(ex.meta_obj.muscles) as [MuscleId, 1 | 0.5 | undefined][];
  const main = entries.find(([, w]) => w === 1) ?? entries[0];
  return main?.[0] ?? 'core';
}

function isLogEditable(log: SessionLog | undefined): boolean {
  if (!log?.closed_at) return true;
  return Date.now() - Date.parse(log.closed_at) < EDIT_WINDOW_H * 3600 * 1000;
}

function emptySession(date: string, finished: boolean): SessionDTO {
  return {
    date,
    week: 1,
    weeks_total: 1,
    day_key: 'descanso',
    day_label: 'Día libre',
    sibling_days: [],
    is_deload: false,
    status: null,
    editable: true,
    items: [],
    extras: {},
    plan_finished: finished,
  };
}

function mergePlanItemsForTurn(
  plan: Plan,
  week: number,
  turn: ResolvedTurn,
  exercises: Map<string, Exercise>,
): PlanItem[] {
  const weekDays = plan.plan_obj.weeks[String(week)] ?? {};
  if (!turn.merged || turn.source_keys.length <= 1) {
    return [...(weekDays[turn.key] ?? [])].sort((a, b) => a.order - b.order);
  }
  // Fusión deduplicada ordenando músculos de prioridad 1 primero
  const byEx = new Map<string, PlanItem>();
  for (const key of turn.source_keys) {
    for (const it of weekDays[key] ?? []) {
      const prev = byEx.get(it.ex_id);
      if (!prev || it.sets > prev.sets) byEx.set(it.ex_id, it);
    }
  }
  const prioMap = plan.plan_obj.priority ?? {};
  return [...byEx.values()].sort((a, b) => {
    const exA = exercises.get(a.ex_id);
    const exB = exercises.get(b.ex_id);
    const pA = exA ? (prioMap[primaryMuscle(exA)] ?? 2) : 2;
    const pB = exB ? (prioMap[primaryMuscle(exB)] ?? 2) : 2;
    if (pA !== pB) return pA - pB;
    return a.order - b.order;
  });
}

function applyOverride(
  item: PlanItem,
  dayKey: string,
  date: string,
  overrides?: Record<string, PlanOverrideEntry>,
): { effective: PlanItem; painRange?: boolean; adapted?: SessionItemDTO['adapted'] } {
  if (!overrides) return { effective: item };
  const specificKey = `${dayKey}:${item.ex_id}`;
  const key = overrides[specificKey] ? specificKey : overrides[item.ex_id] ? item.ex_id : null;
  if (!key) return { effective: item };
  const ov = currentOverride(overrides[key], date);
  if (!ov) return { effective: item };
  const effective: PlanItem = {
    ...item,
    ...(ov.sets !== undefined ? { sets: ov.sets } : {}),
    ...(ov.rep_min !== undefined ? { rep_min: ov.rep_min } : {}),
    ...(ov.rep_max !== undefined ? { rep_max: ov.rep_max } : {}),
    ...(ov.rir !== undefined ? { rir: ov.rir } : {}),
    ...(ov.rest_s !== undefined ? { rest_s: ov.rest_s } : {}),
  };
  const changed =
    effective.sets !== item.sets || effective.rep_min !== item.rep_min || effective.rep_max !== item.rep_max;
  return {
    effective,
    painRange: ov.source === "auto" && (ov.painRange || ov.rep_min === item.rep_min + 2 && ov.rep_max === item.rep_max + 3),
    ...(changed
      ? {
          adapted: {
            key,
            reason: ov.reason ?? 'Ajustado automáticamente por tu historial.',
            base_sets: item.sets,
            base_rep_min: item.rep_min,
            base_rep_max: item.rep_max,
          },
        }
      : {}),
  };
}

async function loadActiveContext(
  userId: string,
  date: string,
  preferredDayKey?: string,
  deferOverrides = false,
): Promise<{
  user: UserPublic;
  plan: Plan;
  week: number;
  siblingDays: string[];
  turn: ResolvedTurn;
  dayKey: string;
  overrides: UserPlanOverrides | null;
  goal: PlanGoal;
}> {
  const user = await userRepo.getPublic(userId);
  if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

  const { active_plan_id, plan_start_date, day_moves, turn_moves } = user.state_obj;
  if (!active_plan_id || !plan_start_date) {
    throw new AppError('no_plan', 'Elige un plan antes de iniciar tu sesión.', 400);
  }

  const [plan, overrides] = await Promise.all([
    planService.getPlan(active_plan_id),
    deferOverrides ? null : userRepo.getPlanOverrides(userId, active_plan_id),
  ]);
  if (!plan) throw new AppError('plan_not_found', 'Tu plan activo no existe en el banco.', 404);

  const rawWeek = cycleAt(user.state_obj, date).week;
  if (rawWeek > plan.weeks_total) {
    throw new AppError('plan_finished', 'Ya completaste todas las semanas de este plan.', 400);
  }

  const resolved = resolvedTurnsFor(plan, date, day_moves, turn_moves ?? []);
  const siblingDays = resolved.map((t) => t.key);
  if (siblingDays.length === 0) {
    throw new AppError('rest_day', 'Hoy toca descanso según tu calendario.', 400);
  }

  if (preferredDayKey && !siblingDays.includes(preferredDayKey)) {
    throw new AppError('invalid_day', 'El turno no corresponde a esta fecha.');
  }
  if (date < plan_start_date || date > todayBogota())
    throw new AppError('invalid_date', 'Fecha fuera del plan.');
  const turn =
    (preferredDayKey ? resolved.find((t) => t.key === preferredDayKey) : resolved[0]) ?? resolved[0]!;
  const goal: PlanGoal = overrides?.goal ?? user.state_obj.active_goal ?? 'muscle';

  return { user, plan, week: rawWeek, siblingDays, turn, dayKey: turn.key, overrides, goal };
}

function morningCheck(user:UserPublic,turn:ResolvedTurn,date:string,logs:SessionLog[]) {
  if (turn.slot ? turn.slot !== 'pm' : !turn.key.endsWith('_pm')) return;
  return logs.find(l => belongs(l,user.state_obj) && l.session_date === date &&
    l.day_key === turn.key.replace(/_pm$/, '_am') && l.day_key !== turn.key &&
    l.log_obj.reported && !l.log_obj.pending_close)?.log_obj.checkin;
}

function buildSessionItems(
  user: UserPublic,
  plan: Plan,
  week: number,
  turn: ResolvedTurn,
  date: string,
  isDeload: boolean,
  log: (Pick<SessionLog, 'log_obj'> & Partial<Pick<SessionLog, 'closed_at'>>) | undefined,
  exercises: Map<string, Exercise>,
  overrides: UserPlanOverrides | null,
  goal: PlanGoal,
  logs: SessionLog[] = [],
): SessionItemDTO[] {
  const am = morningCheck(user,turn,date,logs);
  const check = log?.log_obj.reported ? log.log_obj.checkin :
    (dailyState(am) === 'protect' || am?.pain ? am : undefined);
  exercises = catalog(plan, exercises);
  const planItems = mergePlanItemsForTurn(plan, week, turn, exercises);
  if (planItems.length === 0) return [];

  const baseline = new BaselineEngine({
    sex: user.sex,
    weight_kg: user.weight_kg,
    level: user.level,
    today: date,
    history: user.state_obj.e1rm_map,
    catalog: exercises,
  });
  const adaptive = new AdaptiveEngine({ today: date, level: user.level, goal });

  try {
    const out: SessionItemDTO[] = [];
    const recent =
      goal === 'muscle' && !isDeload ? strongRun(user.state_obj.recentTraining, date) : undefined;
    const segments = log?.log_obj.segments ?? [];
    const byExercise = new Map<string, SetLog[]>();
    for (const set of log?.log_obj.sets ?? []) {
      const group = byExercise.get(set.ex_id) ?? [];
      group.push(set);
      byExercise.set(set.ex_id, group);
    }
    const sensitive = sensitiveZones(user.state_obj.e1rm_map, exercises, date);
    const homeHistory = [...(user.state_obj.homeCarry ?? []), ...(user.state_obj.recentTraining ?? [])];
    const scheduled = plan.plan_obj.deload_weeks.includes(week);
    const returning = cycleAt(user.state_obj, date).returning;
    for (const baseItem of planItems) {
      const applied = applyOverride(baseItem, turn.key, date, isDeload ? undefined : overrides?.overrides_obj);
      const adapted = applied.adapted;
      const orig = baseItem.ex_id;
      const previous = segments.filter((part) => part.plan.ex_id === orig);
      const used = previous.reduce((n, part) => n + (byExercise.get(part.ex_id)?.length ?? 0), 0);
      const active =
        log?.log_obj.swaps[orig] ??
        (user.state_obj.temporary?.date === date ? user.state_obj.temporary.swaps[orig] : undefined) ??
        user.state_obj.custom_swaps[orig] ??
        orig;
      const saved = log?.log_obj.targets?.[orig];
      for (const part of [...previous, undefined]) {
        const ex = exercises.get(part?.ex_id ?? active) ?? exercises.get(orig);
        if (!ex) continue;
        const done = (byExercise.get(ex.id) ?? []).sort((a, b) => a.set_idx - b.set_idx);
        const frozen =
          part ?? ((done.length || log?.closed_at) && (!saved?.effective_id || saved.effective_id === ex.id) ? saved : undefined);
        const item = frozen?.plan ?? previous[0]?.plan ?? applied.effective;
        const home = ex.meta_obj.home;
        const mem = home ? undefined : user.state_obj.e1rm_map[ex.id];
        const stepKg = home ? 0 : user.state_obj.step_overrides[ex.id] ?? ex.step_kg;
        const goalRir = Math.max(item.rir, GOAL_PROFILES[goal].rir_floor);
        const baseRes = home ? { kg:0, source:'home' } : baseline.compute({
          exercise: ex,
          memory: mem,
          target: { reps: item.rep_min, rir: goalRir },
          stepOverride: stepKg,
        });
        const basePrediction =
          frozen?.prediction ??
          (home ? homePlan(item, home, ex.id, date, homeHistory, isDeload || returning) : adaptive.predict(item, mem, baseRes.kg, {
            scheduled, returning, painRange: applied.painRange,
            is_deload: isDeload,
            step_kg: stepKg,
            substitutes: ex.meta_obj.substitutes,
          }));

        if (!frozen && baseRes.source === 'transfer' && basePrediction.action === 'new')
          basePrediction.reason_simple =
            'Estimación basada en tus ejercicios similares. Ajusta el peso si hace falta.';
        const basis =
          !frozen &&
          !isDeload &&
          mem &&
          (basePrediction.action === 'up' || basePrediction.action === 'reps_up' || basePrediction.bridge)
            ? {
                base: basePrediction,
                lastKg: mem.last_kg,
                lastReps: item.technique === 'normal' ? Math.min(...mem.last_reps) : mem.last_reps[0],
                local: [...sensitive].some(m => ex.meta_obj.muscles[m]),
                tech: mem.last_pain === 0 && mem.last_complete !== false ? mem.last_tech : null,
                limit: item.rep_max,
                extraRep:
                  item.technique === 'normal' &&
                  !previous.length &&
                  !adapted &&
                  !log?.log_obj.retroactive &&
                  roomForExtra(mem, basePrediction, recent?.get(ex.id)),
              }
            : undefined;
        const homeBase = home && !frozen && !previous.length ? basePrediction : undefined;
        const prediction = homeBase ? homeDaily(homeBase,item,dailyState(check)==='protect' || (!!check && check.pain > 0), !!check && check.pain>=2) : basis
          ? dailyAdjustment(basis, check)
          : basePrediction;
        const split = previous.length > 0;
        const allocated = part ? done.length : (previous[0]?.prediction.sets ?? prediction.sets) - used;
        out.push({
          ...(split ? { split: part ? ('previous' as const) : ('current' as const) } : {}),
          ex_id: ex.id,
          original_ex_id: item.ex_id,
          name: ex.name,
          ...(home ? { home, homeBase } : {}),
          is_compound: ex.is_compound,
          chip: primaryMuscle(ex),
          interval: medianInterval(mem?.intervals ?? []),
          plan: item,
          prediction: split ? { ...prediction, sets: allocated } : prediction,
          basis: split ? undefined : basis,
          step_kg: stepKg,
          layer1: {
            tip: PlainLanguageAdapter.layer1(item, ex),
            ...(ex.meta_obj.media_query ? { media_query: ex.meta_obj.media_query } : {}),
          },
          layer2: {
            ...(home ? {tech: item.tempo ? PlainLanguageAdapter.tempo(item.tempo) : unitNames[home.unit],
              science: ex.meta_obj.tech_science} : PlainLanguageAdapter.layer2({ ...item, rir: prediction.rir }, ex, mem)),
            e1rm: mem?.e1rm ?? null,
          },
          turnSwap: Boolean(log?.log_obj.swaps[orig]),
          substitutes: part
            ? []
            : alternatives(orig, exercises, item.technique === 'normal').filter(({id}) =>
                id !== ex.id && !planItems.some(other => other !== baseItem && other.ex_id === id) &&
                !segments.some(seg => seg.ex_id === id) && !byExercise.has(id)),
          ...(adapted ? { adapted } : {}),
          ...(mem?.inferred_rir !== undefined ? { inferred_rir: mem.inferred_rir } : {}),
          done,
        });
      }
    }
    const occupied = new Set(out.map((i) => i.ex_id));
    for (const i of out) i.substitutes = i.substitutes.filter((s) => !occupied.has(s.id)).slice(0, 5);
    if (log?.closed_at || log?.log_obj.retroactive || isDeload || returning) return out;
    return out.map(i => {
      const harder = i.home?.harder;
      if (!harder || i.homeBase?.swap_to !== harder || i.ex_id !== i.original_ex_id ||
          i.split || i.done.length || i.turnSwap || i.plan.technique !== 'normal' ||
          occupied.has(harder) || !i.substitutes.some(s => s.id === harder)) return i;
      const ex = exercises.get(harder);
      const home = ex?.meta_obj.home;
      if (!ex || home?.mode !== 'fuerza' || home.unit !== 'reps') return i;
      const base = homePlan(i.plan,home,harder,date,homeHistory,false);
      if (base.action === 'cut_pain' || (home.easier && base.swap_to === home.easier)) return i;
      occupied.add(harder);
      const prediction = {...base,swap_to:undefined,undoReps:undefined,
        reason_simple:'Alcanzaste el máximo con facilidad dos días. Hoy subimos la dificultad.'};
      const next: SessionItemDTO = {...i,ex_id:harder,home,name:ex.name,chip:primaryMuscle(ex),
        turnSwap:true,is_compound:ex.is_compound,homeBase:prediction,prediction,
        substitutes:[{id:i.ex_id,name:i.name},...i.substitutes.filter(s=>s.id!==harder)],
        layer1:{tip:PlainLanguageAdapter.layer1(i.plan,ex),media_query:ex.meta_obj.media_query},
        layer2:{...i.layer2,science:ex.meta_obj.tech_science}};
      return chooseHome({...i,homeChoice:{original:i,next}},check);
    });
  } finally {
    baseline.dispose();
    adaptive.dispose();
  }
}

// El marcador viaja en la misma escritura condicional que la acción. Permite recuperar
// el recibo si la conexión se corta entre guardar el turno y responder al Atajo.
type WatchWrite = { mark: string; state: string; rev: number };
function watchChange(write: WatchWrite | undefined, user: UserPublic, log?: SessionLog) {
  if (!write) return {};
  if (
    log?.closed_at ||
    log?.log_obj.pending_close ||
    (user.state_obj.revision ?? '') !== write.state ||
    1 + (log?.log_obj.sync_rev ?? 0) + (user.state_obj.warmup_rev ?? 0) !== write.rev
  )
    throw new AppError('changed', 'Abre de nuevo la tarjeta.', 409);
  return { watch_started: true, watch_marks: [...(log?.log_obj.watch_marks ?? []).slice(-63), write.mark] };
}

export const sessionService = {
  async startWatch(
    userId: string,
    input: { date: string; day_key: string; run_id: string; watch: WatchWrite },
  ) {
    const { date, day_key } = input;
    const [{ user, plan, week }, logs] = await Promise.all([
      loadActiveContext(userId, date, day_key, true),
      userRepo.getLogs(userId, { date }),
    ]);
    const log = logs.find((l) => belongs(l, user.state_obj) && l.day_key === day_key);
    if (
      (user.state_obj.run_id ?? plan.id) !== input.run_id ||
      log?.log_obj.watch_started ||
      log?.log_obj.sets.length
    )
      throw new AppError('changed', 'Abre de nuevo la tarjeta.', 409);
    await userRepo.upsertLog({
      ...(log?.id ? { id: log.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      week_num: week,
      day_key,
      session_date: date,
      closed_at: null,
      status: log?.status ?? null,
      log_obj: {
        sets: [],
        swaps: {},
        checkin: { ...CHECKIN_DEFAULTS },
        run_id: user.state_obj.run_id,
        ...log?.log_obj,
        watch_started_at: new Date().toISOString(),
        ...watchChange(input.watch, user, log),
      },
    });
  },
  async getToday(
    userId: string,
    opts?: {
      date?: string;
      dayKey?: string;
      watch?: boolean;
      matchTurn?: (run: string, key: string) => boolean;
    },
  ): Promise<SessionDTO> {
    const date = opts?.date ?? todayBogota();
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

    const { active_plan_id, plan_start_date, day_moves, turn_moves, deload_flag, deload_until } =
      user.state_obj;
    const family = !opts?.watch && familyProfile(userId, user.state_obj.family_profile_id);
    const greeting = family ? messageCalendar(userId, true, user.created_at)(todayBogota()) : undefined;
    const last = user.state_obj.recentTraining?.at(-1);
    const welcome = {
      ...(greeting
        ? { familyMessage: [greeting.personal, greeting.title + '.', greeting.body].join(' ') }
        : {}),
      ...(!opts?.watch &&
      !opts?.date &&
      last &&
      last.date === addDays(date, -1) &&
      (!last.closedAt || Date.now() - Date.parse(last.closedAt) < EDIT_WINDOW_H * 3600000)
        ? { previousClose: { date: last.date, key: last.key } }
        : {}),
    };
    if (!active_plan_id || !plan_start_date) return { ...emptySession(date, true), ...welcome };
    if (date < plan_start_date || (opts?.watch && date > todayBogota())) {
      if (opts?.watch) return emptySession(date, false);
      throw new AppError('invalid_date', 'Fecha fuera del plan.');
    }

    const [plan, overrides] = await Promise.all([
      planService.getPlan(active_plan_id),
      userRepo.getPlanOverrides(userId, active_plan_id),
    ]);
    if (!plan) return { ...emptySession(date, true), ...welcome };

    const week = cycleAt(user.state_obj, date).week;
    if (week > plan.weeks_total) return { ...emptySession(date, true), ...welcome };

    const resolved = resolvedTurnsFor(plan, date, day_moves, turn_moves ?? []);
    const siblingDays = resolved.map((t) => t.key);
    if (opts?.dayKey !== undefined && !siblingDays.includes(opts.dayKey))
      throw new AppError('invalid_day', 'Este turno cambió. Vuelve a Hoy.');
    const goal: PlanGoal = overrides?.goal ?? user.state_obj.active_goal ?? 'muscle';
    if (!siblingDays.length || (!opts?.watch && !resolved.some(t=>t.source_keys.some(k=>plan.plan_obj.weeks[String(week)]?.[k]?.length)))) {
      const rest = { ...emptySession(date, false), week, weeks_total:plan.weeks_total, goal };
      if (opts?.watch) return rest;
      const [recent,base] = await Promise.all([
        userRepo.getLogs(userId,{from:addDays(mondayOfWeek(date),-7),progressOnly:true}),
        userRepo.getExercises(),
      ]);
      const coach: RestCoach = {review:weekReview(recent,user.state_obj,date,catalog(plan,base))};
      const cycle = cycleAt(user.state_obj,date);
      for (let offset=1;offset<=14 && !coach.next;offset++) {
        const day = addDays(date,offset);
        // Proyectar desde hoy sin inventar una pausa por los días futuros.
        const futureWeek = cycleAt({plan_start_date,plan_pauses:cycle.pauses,recentTraining:[]},day).week;
        if (futureWeek > plan.weeks_total) break;
        const turns = resolvedTurnsFor(plan,day,day_moves,turn_moves ?? []);
        for (const t of turns) {
          const light = plan.plan_obj.deload_weeks.includes(futureWeek) || Boolean(deload_flag && (!deload_until || day<=deload_until));
          const items = buildSessionItems(user,plan,futureWeek,t,day,light,undefined,base,overrides,goal);
          if (!items.length) continue;
          const pick = items.find(i=>i.prediction.action==='cut_pain') ?? items.find(i=>isStrength(i.ex_id));
          coach.next = {date:day,label:dayLabelFor(day,t.key,t.slot,t.merged),
            exercises:items.map(i=>i.name),
            optional:optionalAfternoon(plan,turns.map(turn=>turn.key))===t.key,
            minutes:Math.ceil(items.reduce((n,i)=>n+i.prediction.sets*(movementSeconds(i)+restStep(i).seconds),0)/60),
            focus:pick ? pick.name+' · '+pick.prediction.reason_simple : 'Sigue el ritmo previsto en tu plan.'};
          break;
        }
      }
      return { ...rest, coach, ...welcome };
    }

    const [logs, exercises] = await Promise.all([
      userRepo.getLogs(userId, { date }),
      userRepo.getExercises(),
    ]);

    const current = new Map(
      logs.filter((l) => belongs(l, user.state_obj) && l.session_date === date).map((l) => [l.day_key, l]),
    );
    const open = (t: ResolvedTurn) => !current.get(t.key)?.closed_at;
    const active = (t: ResolvedTurn) => {
      const obj = current.get(t.key)?.log_obj;
      return open(t) && (obj?.watch_started || obj?.sets.length);
    };
    const selectTurn = () => {
      if (opts?.matchTurn)
        return resolved.find((t) => opts.matchTurn?.(user.state_obj.run_id ?? plan.id, t.key));
      if (opts?.dayKey) return resolved.find((t) => t.key === opts.dayKey);
      if (opts?.watch) return resolved.find(active) ?? resolved.find(open) ?? resolved.at(-1);
    };
    const turn = selectTurn() ?? resolved[0]!;
    const dayKey = turn.key;
    const log = current.get(dayKey);
    const summary =
      log?.closed_at && !log.log_obj.pending_close
        ? {
            ...weeklySummary(log, opts?.watch ? [] : await userRepo.getLogs(userId,{
              previous:{plan:plan.id,day:dayKey,run:log.log_obj.run_id,before:date},
              from:plan_start_date,limit:1,progressOnly:true,
            })),
            records: log.log_obj.records,
          }
        : undefined;
    const autoDeload = Boolean(deload_flag && (!deload_until || date <= deload_until));
    const isDeload = plan.plan_obj.deload_weeks.includes(week) || autoDeload;

    const items = buildSessionItems(user, plan, week, turn, date, isDeload, log, exercises, overrides, goal, logs);
    const optional = optionalAfternoon(plan, siblingDays);
    const optional_pm = optional?.endsWith('_pm') ? optional : undefined;
    return {
      ...welcome,
      date,
      week,
      weeks_total: plan.weeks_total,
      day_key: dayKey,
      suggest_restart: cycleAt(user.state_obj, date).restart,
      watch: user.state_obj.watch ?? { platform: 'apple', auto_sync: true },
      ...(opts?.watch
        ? { watch_started: log?.log_obj.watch_started, watch_marks: log?.log_obj.watch_marks }
        : {}),
      watch_state: user.state_obj.revision ?? '',
      sync_rev: 1 + (log?.log_obj.sync_rev ?? 0) + (user.state_obj.warmup_rev ?? 0),
      deleted_ids: log?.log_obj.deleted_ids,
      day_label: dayLabelFor(date, dayKey, turn.slot, turn.merged) +
        (plan.plan_obj.optional_turns?.includes(dayKey) ? ' · Opcional' : ''),
      sibling_days: siblingDays,
      is_deload: isDeload,
      goal,
      merged: turn.merged,
      retroactive: Boolean(log?.log_obj.retroactive),
      optional_pm,
      warmup: warmupFor(user.state_obj.warmup, dayKey, date, user.state_obj.run_id ?? plan.id),
      morning_checkin: morningCheck(user,turn,date,logs),
      status: log?.status ?? null,
      editable: !log?.closed_at && date <= todayBogota(),
      closed: Boolean(summary),
      closing_pending: Boolean(log?.log_obj.pending_close),
      summary,
      correctable: Boolean(
        log?.log_obj.prior &&
        summary &&
        isLogEditable(log) &&
        user.state_obj.receipts?.at(-1) === (log.log_obj.receipt ?? log.id),
      ),
      checkin: log?.log_obj.reported ? log.log_obj.checkin : undefined,
      run_id: user.state_obj.run_id ?? plan.id,
      items: opts?.watch || log?.closed_at || log?.log_obj.pending_close || log?.log_obj.retroactive
        ? items : withCoachReferences(items, user.state_obj, date),
      extras: {},
      plan_finished: false,
    };
  },

  async saveWarmup(
    userId: string,
    input: { revision?: number; date: string; day_key: string; run_id: string; change: Warmup },
  ) {
    const { user, plan } = await loadActiveContext(userId, input.date, input.day_key, true);
    if ((user.state_obj.run_id ?? plan.id) !== input.run_id)
      throw new AppError('changed_plan', 'El calentamiento era de otro ciclo.', 409);
    const state = user.state_obj;
    if (input.revision !== undefined) {
      const log = (await userRepo.getLogs(userId, { date: input.date })).find(
        (l) => belongs(l, state) && l.day_key === input.day_key,
      );
      if (warmupFor(state.warmup, input.day_key, input.date, input.run_id).state === input.change.state)
        return { saved: true };
      if (log?.closed_at || input.revision !== 1 + (log?.log_obj.sync_rev ?? 0) + (state.warmup_rev ?? 0))
        throw new AppError('changed', 'Actualiza el calentamiento del reloj.', 409);
    }
    await userRepo.saveState(userId, {
      ...state,
      warmup_rev: (state.warmup_rev ?? 0) + 1,
      warmup: mergeWarmup(state, input.day_key, input.date, input.run_id, input.change),
    });
    return { saved: true };
  },

  // El cambio parcial pertenece solo a este turno. Se conserva cada bloque para corregirlo después.
  async switchEquipment(
    userId: string,
    input: { date: string; day_key: string; run_id: string; revision?: number; from: string; to: string },
  ) {
    const { date, day_key, from, to } = input;
    const [{ user, plan, week, turn, overrides, goal }, logs, exercises] = await Promise.all([
      loadActiveContext(userId, date, day_key),
      userRepo.getLogs(userId, { date }),
      userRepo.getExercises(),
    ]);
    const log = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === day_key,
    ) ?? {
      user_id: userId,
      session_date: date,
      plan_id: plan.id,
      day_key,
      week_num: week,
      status: null,
      closed_at: null,
      log_obj: {
        sets: [],
        swaps: {},
        checkin: { ...CHECKIN_DEFAULTS },
        run_id: user.state_obj.run_id,
      } as SessionLog['log_obj'],
    };
    if (
      input.revision !== undefined &&
      input.revision !== 1 + (log.log_obj.sync_rev ?? 0) + (user.state_obj.warmup_rev ?? 0)
    )
      throw new AppError('changed', 'Actualiza la máquina elegida antes de cambiar.', 409);
    if (
      (user.state_obj.run_id ?? plan.id) !== input.run_id ||
      !log ||
      log.closed_at ||
      log.log_obj.pending_close
    )
      throw new AppError('locked', 'El turno cambió o ya terminó.', 409);
    const state = user.state_obj;
    const deload =
      plan.plan_obj.deload_weeks.includes(week) ||
      Boolean(state.deload_flag && (!state.deload_until || date <= state.deload_until));
    const items = buildSessionItems(user, plan, week, turn, date, deload, log, exercises, overrides, goal, logs);
    const item = items.find((i) => i.ex_id === from);
    if (
      !item ||
      items.some((i) => i.ex_id === to) ||
      item.done.length >= item.prediction.sets ||
      !item.substitutes.some((s) => s.id === to) ||
      item.plan.technique !== 'normal'
    )
      throw new AppError(
        'swap_not_allowed',
        'Revisa las series pendientes y elige un sustituto disponible.',
        409,
      );
    const orig = item.original_ex_id;
    const segments = [...(log.log_obj.segments ?? [])];
    if (item.done.length) {
      const total = items
        .filter((i) => i.original_ex_id === orig)
        .reduce((sum, i) => sum + i.prediction.sets, 0);
      segments.push({ ex_id: from, plan: item.plan, prediction: { ...item.prediction, sets: total } });
    }
    const targets = { ...log.log_obj.targets };
    delete targets[orig];
    await userRepo.upsertLog({
      ...log,
      log_obj: { ...log.log_obj, segments, targets, swaps: { ...log.log_obj.swaps, [orig]: to } },
    });
    return { ok: true };
  },

  // Una sola escritura condicional para todo el archivo. El cierre normal es el único que aprende.
  async importMeasured(
    userId: string,
    input: { date: string; day_key: string; run_id: string; activity: string; sets: SetLog[] },
  ) {
    const { date, day_key, run_id, activity, sets } = input;
    const [{ user, plan, week, turn, overrides, goal }, logs, exercises] = await Promise.all([
      loadActiveContext(userId, date, day_key),
      userRepo.getLogs(userId, { date }),
      userRepo.getExercises(),
    ]);
    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === day_key,
    );
    const previous = logs.find((l) => l.log_obj.fit_activity === activity);
    if (
      previous &&
      previous.id === existing?.id &&
      sets.length === previous.log_obj.sets.length &&
      sets.every(
        (s, i) =>
          s.id === previous.log_obj.sets[i]?.id &&
          s.ex_id === previous.log_obj.sets[i]?.ex_id &&
          s.kg === previous.log_obj.sets[i]?.kg &&
          s.reps === previous.log_obj.sets[i]?.reps,
      ) &&
      run_id === (user.state_obj.run_id ?? plan.id)
    )
      return { ok: true };
    if (
      !sets.length ||
      previous ||
      existing?.closed_at ||
      existing?.log_obj.sets.length ||
      run_id !== (user.state_obj.run_id ?? plan.id)
    )
      throw new AppError(
        'fit_conflict',
        'El turno ya tiene registros o esta actividad ya se importó. Revisa tus series.',
        409,
      );
    const deload =
      plan.plan_obj.deload_weeks.includes(week) ||
      Boolean(
        user.state_obj.deload_flag && (!user.state_obj.deload_until || date <= user.state_obj.deload_until),
      );
    const items = buildSessionItems(
      user,
      plan,
      week,
      turn,
      date,
      deload,
      existing,
      exercises,
      overrides,
      goal, logs,
    );
    const targets: NonNullable<SessionLog['log_obj']['targets']> = {},
      swaps = { ...existing?.log_obj.swaps };
    const counts = new Map<string, number>();
    for (const set of sets) {
      const item = items.find((i) => i.ex_id === set.ex_id);
      set.set_idx = (counts.get(set.ex_id) ?? 0) + 1;
      if (!item || item.home || !isStrength(item.ex_id) || set.set_idx > item.prediction.sets)
        throw new AppError('fit_slot', 'Revisa el ejercicio y el número de series.', 409);
      counts.set(set.ex_id, set.set_idx);
      set.rir = item.prediction.rir;
      targets[item.original_ex_id] = {
        plan: item.plan,
        prediction: item.prediction,
        effective_id: item.ex_id,
      };
      swaps[item.original_ex_id] = item.ex_id;
    }
    await userRepo.upsertLog({
      ...(existing?.id ? { id: existing.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      session_date: date,
      week_num: week,
      day_key,
      status: existing?.status ?? null,
      closed_at: null,
      log_obj: {
        ...existing?.log_obj,
        run_id: user.state_obj.run_id,
        fit_activity: activity,
        ...(turn.merged ? { merged: true, source_day_keys: turn.source_keys } : {}),
        sets,
        swaps,
        targets,
        checkin: existing?.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
      },
    });
    return { ok: true };
  },

  async saveRecovery(
    userId: string,
    input: {
      date: string;
      day_key: string;
      run_id: string;
      id: string;
      done_at: string;
      value: NonNullable<SetLog['recovery']>;
    },
  ) {
    const [user, logs] = await Promise.all([
      userRepo.getPublic(userId),
      userRepo.getLogs(userId, { date: input.date }),
    ]);
    const log =
      user &&
      logs.find(
        (l) => belongs(l, user.state_obj) && l.session_date === input.date && l.day_key === input.day_key,
      );
    if (!log || input.run_id !== (log.log_obj.run_id ?? log.plan_id)) return { saved: false };
    const target = log.log_obj.sets.find((s) => s.id === input.id && s.done_at === input.done_at);
    if (
      !target?.confirmed ||
      target.late_entry ||
      !target.hr_avg ||
      target.recovery ||
      log.log_obj.pending_close ||
      log.log_obj.deleted_ids?.includes(input.id)
    )
      return { saved: false };
    const sets = log.log_obj.sets.map((s) => (s === target ? { ...s, recovery: input.value } : s));
    await userRepo.upsertLog({ ...log, log_obj: { ...log.log_obj, sets } });
    return { saved: true };
  },

  async saveSet(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string; set: SetLog; watch?: WatchWrite },
    following: readonly SetLog[] = [],
    watchItem?: SessionItemDTO,
  ): Promise<{ ok: true }> {
    const date = input.date ?? todayBogota();
    const [{ user, plan, week, turn }, logs] = await Promise.all([
      loadActiveContext(userId, date, input.day_key, true),
      userRepo.getLogs(userId, { date }),
    ]);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    const home = plan.plan_obj.exercises?.find(ex => ex.id === input.set.ex_id)?.meta_obj.home;
    if (home && (input.set.kg !== 0 || following.some(s => s.kg !== 0)))
      throw new AppError('home_weight', 'Este movimiento se registra sin peso adicional.', 400);
    if (home) input = { ...input, set: { ...input.set, homeUnit: home.unit } };
    const marker = watchChange(input.watch, user, existing);
    const prevSets = existing?.log_obj.sets ?? [];
    const original = prevSets.find((s) => s.id === input.set.id);
    if (
      input.set.event_id &&
      prevSets.some(
        (set) =>
          set.event_id === input.set.event_id &&
          set.device_id === input.set.device_id &&
          set.id !== input.set.id,
      )
    )
      throw new AppError('duplicate_event', 'Este registro del reloj ya corresponde a otra serie.', 409);
    if (following.length && (original || existing?.closed_at))
      throw new AppError('batch_changed', 'Revisa las series guardadas.', 409);
    const outcome = resolveSyncConflict(original, input.set, existing?.log_obj.deleted_ids);
    if (outcome === 'conflict')
      throw new AppError('stale_set', 'Ya hay una corrección o se deshizo esta serie. Revisa el turno.', 409);
    if (outcome === 'replay') {
      if (existing?.log_obj.pending_close) await this.close(userId, input);
      return { ok: true };
    }
    if (existing?.log_obj.pending_close)
      throw new AppError('closing', 'Termina de sincronizar el cierre antes de corregir.', 409);
    if (existing?.closed_at) {
      await this.close(userId, input, input.set);
      return { ok: true };
    }
    // El primer registro fija la prescripción. Los cambios de equipo y tramos
    // divididos conservan la resolución completa para validar su cupo.
    const frozen = Object.entries(existing?.log_obj.targets ?? {}).filter(
      ([key,t]) => (t.effective_id ?? key) === input.set.ex_id);
    const done = prevSets.filter(s => s.ex_id === input.set.ex_id);
    let item: Pick<SessionItemDTO,'ex_id'|'original_ex_id'|'done'|'prediction'|'plan'|'split'> | undefined;
    // Solo la ruta interna puede aportar la tarjeta ya resuelta. watchChange
    // acaba de contrastar las revisiones del usuario y del turno con la BD.
    if (input.watch && watchItem && watchItem.ex_id === input.set.ex_id &&
        watchItem.done.length === done.length && watchItem.done.every((v,i) => v.id === done[i]?.id))
      item = watchItem;
    if (!item && frozen.length === 1 && done.length && !existing?.log_obj.segments?.length) {
      const [key,t] = frozen[0]!;
      if (key === t.plan.ex_id && existing?.log_obj.swaps?.[key] === input.set.ex_id &&
          Number.isInteger(t.prediction.sets) && Number.isFinite(t.prediction.rir)) {
        item = {ex_id:input.set.ex_id, original_ex_id:key, done, plan:t.plan, prediction:t.prediction};
      }
    }
    if (!item) {
      const [exercises,overrides] = await Promise.all([
        userRepo.getExercises(), userRepo.getPlanOverrides(userId,plan.id),
      ]);
      const goal = overrides?.goal ?? user.state_obj.active_goal ?? 'muscle';
      const light = plan.plan_obj.deload_weeks.includes(week) ||
        Boolean(user.state_obj.deload_flag && (!user.state_obj.deload_until || date <= user.state_obj.deload_until));
      item = buildSessionItems(user,plan,week,turn,date,light,existing,exercises,overrides,goal,logs)
        .find(it => it.ex_id === input.set.ex_id);
    }
    if (
      !item ||
      (item.split === 'previous' && !original) ||
      (!original && input.set.set_idx !== item.done.length + 1) ||
      input.set.set_idx > item.prediction.sets ||
      prevSets.some(
        (s) => s.id !== input.set.id && s.ex_id === input.set.ex_id && s.set_idx === input.set.set_idx,
      )
    ) {
      throw new AppError('bad_slot', 'Revisa la serie. El ejercicio o la posición ya cambiaron.', 409);
    }
    const nextSets = prevSets.filter((s) => s.id !== input.set.id);
    const measured = {
      ...original,
      ...input.set,
      ...(original ? { late_entry: original.late_entry } : {}),
      done_at: original?.done_at ?? input.set.done_at,
      confirmed: true,
      revision: (original?.revision ?? 0) + 1,
      source: original?.source ?? input.set.source ?? ('web' as const),
    };
    nextSets.push(prescribedEffort(measured, item.prediction.rir));
    for (const [offset, entry] of following.entries()) {
      if (
        entry.ex_id !== item.ex_id ||
        entry.set_idx !== input.set.set_idx + offset + 1 ||
        entry.set_idx > item.prediction.sets ||
        entry.revision ||
        existing?.log_obj.deleted_ids?.includes(entry.id) ||
        nextSets.some(
          (old) =>
            old.id === entry.id ||
            (old.ex_id === item.ex_id && old.set_idx === entry.set_idx) ||
            (old.event_id === entry.event_id && old.device_id === entry.device_id),
        )
      )
        throw new AppError('batch_changed', 'Revisa las series guardadas.', 409);
      nextSets.push(prescribedEffort({ ...entry, ...(home ? {homeUnit: home.unit} : {}), revision: 1, confirmed: true }, item.prediction.rir));
    }
    nextSets.sort((a, b) => a.set_idx - b.set_idx);

    await userRepo.upsertLog({
      ...(existing?.id ? { id: existing.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      session_date: date,
      week_num: week,
      day_key: input.day_key,
      status: existing?.status ?? null,
      log_obj: {
        ...existing?.log_obj,
        ...(turn.merged ? { merged: true, source_day_keys: turn.source_keys } : {}),
        run_id: user.state_obj.run_id,
        ...marker,
        sets: nextSets,
        targets: {
          ...existing?.log_obj.targets,
          ...(item.split === 'previous'
            ? {}
            : {
                [item.original_ex_id]: {
                  plan: item.plan,
                  prediction: item.prediction,
                  effective_id: item.ex_id,
                },
              }),
        },
        checkin: existing?.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
        ...(existing?.log_obj.body_kg !== undefined ? { body_kg: existing.log_obj.body_kg } : {}),
        swaps: {
          ...existing?.log_obj.swaps,
          ...(item.split === 'previous' ? {} : { [item.original_ex_id]: item.ex_id }),
        },
      },
      closed_at: existing?.closed_at ?? null,
    });

    return { ok: true };
  },

  async undo(
    userId: string,
    input: {
      date: string;
      day_key: string;
      run_id: string;
      id: string;
      revision?: number;
      watch?: WatchWrite;
    },
  ) {
    const [{ user, plan }, logs] = await Promise.all([
      loadActiveContext(userId, input.date, input.day_key, true),
      userRepo.getLogs(userId, { date: input.date }),
    ]);
    const log = logs.find(
      (l) => belongs(l, user.state_obj) && l.day_key === input.day_key,
    );
    if (!log || (user.state_obj.run_id ?? plan.id) !== input.run_id || log.closed_at) {
      throw new AppError('locked', 'Esta sesión cambió o está cerrada.', 409);
    }
    const target = log.log_obj.sets.find((s) => s.id === input.id);
    if (!target) {
      if (log.log_obj.deleted_ids?.includes(input.id)) return { ok: true };
      throw new AppError('missing_set', 'La serie todavía no está guardada.', 409);
    }
    if ((target.revision ?? 0) !== input.revision)
      throw new AppError('stale_undo', 'La serie se corrigió. Revísala antes de deshacer.', 409);
    if (log.log_obj.sets.some((s) => s.ex_id === target.ex_id && s.set_idx > target.set_idx)) {
      throw new AppError('not_last', 'Deshaz primero la última serie.');
    }
    const sets = log.log_obj.sets.filter((s) => s.id !== target.id);
    const swaps = { ...log.log_obj.swaps };
    const targets = { ...log.log_obj.targets };
    const parts = log.log_obj.segments ?? [];
    const segments = parts.filter((p) => sets.some((s) => s.ex_id === p.ex_id));
    const released = parts.find((p) => p.ex_id === target.ex_id);
    if (released && !segments.some((p) => p.plan.ex_id === released.plan.ex_id)) {
      const current = targets[released.plan.ex_id];
      if (current)
        targets[released.plan.ex_id] = {
          ...current,
          prediction: { ...current.prediction, sets: released.prediction.sets },
        };
    }
    if (!sets.some((s) => s.ex_id === target.ex_id)) {
      for (const [orig, id] of Object.entries(swaps)) {
        if (id !== target.ex_id) continue;
        delete targets[orig];
        if (!segments.some((p) => p.plan.ex_id === orig)) delete swaps[orig];
      }
    }
    await userRepo.upsertLog({
      ...log,
      log_obj: {
        ...log.log_obj,
        ...watchChange(input.watch, user, log),
        deleted_ids: [...(log.log_obj.deleted_ids ?? []), target.id],
        targets,
        swaps,
        sets,
        segments,
      },
    });
    return { ok: true };
  },

  async saveCheckIn(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string; checkin: CheckIn; body_kg?: number },
  ): Promise<{ ok: true; status: Readiness }> {
    const date = input.date ?? todayBogota();
    const [{ user, plan, week }, logs] = await Promise.all([
      loadActiveContext(userId, date, input.day_key, true),
      userRepo.getLogs(userId, { date }),
    ]);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (existing?.closed_at) {
      throw new AppError('edit_locked', 'La sesión ya está cerrada.', 403);
    }

    if (existing?.log_obj.sets.length)
      throw new AppError('started', 'Ya empezaste el turno. Se conserva tu evaluación inicial.', 409);
    const readiness = new ReadinessEngine();
    const { status } = readiness.compute({ checkin: input.checkin, perf: [] });
    readiness.dispose();

    await userRepo.upsertLog({
      ...(existing?.id ? { id: existing.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      session_date: date,
      week_num: week,
      day_key: input.day_key,
      status,
      log_obj: {
        ...existing?.log_obj,
        run_id: user.state_obj.run_id,
        reported: true,
        sets: existing?.log_obj.sets ?? [],
        checkin: input.checkin,
        ...(input.body_kg !== undefined
          ? { body_kg: input.body_kg }
          : existing?.log_obj.body_kg !== undefined
            ? { body_kg: existing.log_obj.body_kg }
            : {}),
        swaps: existing?.log_obj.swaps ?? {},
      },
      closed_at: existing?.closed_at ?? null,
    });

    if (input.body_kg !== undefined) {
      await userRepo.updateProfile(userId, { weight_kg: input.body_kg, date }, user);
    }

    return { ok: true, status };
  },

  /**
   * Flujo "Ya entrené (sin celular)":
   * Registra la sesión con retroactive = true (1 toque o con cargas clave editadas).
   * Suma 100 % al volumen semanal, racha y adherencia; protege los tiempos reales (sin done_at falso)
   * y solo crea récords ★ si el usuario editó explícitamente un peso/reps mayor.
   */
  async completeRetroactive(
    userId: string,
    input: {
      date?: string;
      day_key: string;
      adjustments?: { ex_id: string; kg: number; reps: number }[];
    },
  ): Promise<{ ok: true; status: Readiness }> {
    const today = todayBogota();
    const date = input.date ?? today;
    if (mondayOfWeek(date) !== mondayOfWeek(today) || date > today) {
      throw new AppError(
        'invalid_date',
        'Solo puedes registrar sesiones de hoy o días pasados de esta semana.',
        400,
      );
    }

    const [{ user, plan, week, turn, overrides, goal }, logs, exercises] = await Promise.all([
      loadActiveContext(userId, date, input.day_key),
      userRepo.getLogs(userId, { date }),
      userRepo.getExercises(),
    ]);
    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (existing?.log_obj.sets.length && !existing.closed_at)
      throw new AppError('started', 'Ya registraste series. Termina ese turno desde Hoy.', 409);
    if (existing?.closed_at) {
      throw new AppError('already_closed', 'Esa sesión ya fue completada.', 409);
    }

    const isDeload =
      plan.plan_obj.deload_weeks.includes(week) ||
      Boolean(
        user.state_obj.deload_flag && (!user.state_obj.deload_until || date <= user.state_obj.deload_until),
      );
    const items = buildSessionItems(
      user,
      plan,
      week,
      turn,
      date,
      isDeload,
      existing,
      exercises,
      overrides,
      goal, logs,
    );
    if (!items.length) throw new AppError('no_items', 'No hay ejercicios en este turno.', 400);

    const adjMap = new Map((input.adjustments ?? []).map((a) => [a.ex_id, a]));
    const nowIso = new Date().toISOString();
    const sets: SetLog[] = [];
    const swaps: Record<string, string> = { ...(existing?.log_obj.swaps ?? {}) };
    const nextMap: Record<string, ExerciseMemory> = { ...user.state_obj.e1rm_map };
    const records: string[] = [];

    const adaptive = new AdaptiveEngine({ today: date, level: user.level, goal });
    try {
      for (const item of items) {
        swaps[item.original_ex_id] = item.ex_id;
        const adj = adjMap.get(item.ex_id);
        if (item.home && adj?.kg) throw new AppError('home_weight', 'Registra el movimiento sin kilos.', 400);
        const kg = adj ? adj.kg : item.prediction.kg;
        const reps = adj ? adj.reps : item.prediction.reps;
        const exSets: SetLog[] = [];
        for (let idx = 1; idx <= item.prediction.sets; idx++) {
          const s: SetLog = {
            id: crypto.randomUUID(),
            ...(item.home ? {homeUnit:item.home.unit} : {}),
            confirmed: Boolean(adj),
            ex_id: item.ex_id,
            set_idx: idx,
            kg,
            reps,
            rir: item.prediction.rir,
            effort_reported: false,
            pain: null,
            tech: null,
            confidence_level: adj ? 'manual' : 'estimated',
            done_at: nowIso,
          };
          exSets.push(s);
          sets.push(s);
        }

        // Los valores sugeridos no son mediciones. Nunca sustituir una sesión posterior.
        if (
          adj &&
          !isDeload &&
          !item.home && isStrength(item.ex_id) &&
          kg > 0 &&
          (!nextMap[item.ex_id] || nextMap[item.ex_id]!.updated < date)
        ) {
          const prev = nextMap[item.ex_id];
          const updated = adaptive.updateMemory(
            prev,
            exSets,
            date,
            item.prediction.sets,
            item.plan.technique,
            item.plan,
            item.prediction.kg,
            item.prediction.reps,
            true, // Las cargas retroactivas no prueban que se haya intentado una subida.
          );
          if (updated?.pending_jump) nextMap[item.ex_id] = updated;
          else if (updated) {
            saveInferredEffort(exSets, updated);
            // Solo declarar récord ★ si el usuario editó explícitamente un peso/reps mayor
            if (
              adj &&
              prev?.samples.length &&
              updated.e1rm > Math.max(...prev.samples.map((s) => s.e1rm)) + 0.01
            ) {
              records.push(item.name);
            }
            nextMap[item.ex_id] = updated;
          }
        }
      }
    } finally {
      adaptive.dispose();
    }

    const receipt = crypto.randomUUID();
    const status: Readiness = 'solid';
    await userRepo.commitClose({
      revision: user.state_obj.revision,
      overrideVersion: overrides?.updated_at,
      log: {
        ...(existing?.id ? { id: existing.id } : {}),
        user_id: userId,
        plan_id: plan.id,
        session_date: date,
        week_num: week,
        day_key: input.day_key,
        status,
        log_obj: {
          ...existing?.log_obj,
          retroactive: true,
          confirmed: [...adjMap.keys()],
          ...(turn.merged ? { merged: true, source_day_keys: turn.source_keys } : {}),
          run_id: user.state_obj.run_id,
          deload: isDeload,
          records,
          receipt,
          pending_close: false,
          sets,
          checkin: existing?.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
          swaps,
        },
        closed_at: nowIso,
      },
      changes: {
        receipts: [...(user.state_obj.receipts ?? []).slice(-63), receipt],
        plan_pauses: cycleAt(user.state_obj,date).pauses,
        recentTraining: recordTurn(user.state_obj.recentTraining, {
          date,
          key: turn.key,
          good: false,
          easy: [],
        }),
        e1rm_map: nextMap,
      },
    });

    return { ok: true, status };
  },

  async close(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string; revision?: number; watch?: WatchWrite;
      confirmedMissing?: number; addition?: { set: SetLog; revision: number } },
    correction?: SetLog,
  ): Promise<{ status: Readiness; next: { deload_triggered: boolean; message: string } }> {
    const date = input.date ?? todayBogota();
    const [{ user, plan, week, turn, overrides, goal }, logs, exercises] = await Promise.all([
      loadActiveContext(userId, date, input.day_key),
      userRepo.getLogs(userId, { from: mondayOfWeek(date) }),
      userRepo.getExercises(),
    ]);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (!existing?.log_obj.sets.length) {
      throw new AppError('no_sets', 'Registra al menos una serie antes de terminar la sesión.', 400);
    }
    const closeMarker = watchChange(input.watch, user, existing);
    const retry = Boolean(existing.log_obj.pending_close);
    if (
      input.revision !== undefined &&
      !existing.closed_at &&
      input.revision !== 1 + (existing.log_obj.sync_rev ?? 0) + (user.state_obj.warmup_rev ?? 0)
    )
      throw new AppError('changed', 'Sincroniza las últimas series antes de cerrar.', 409);
    const addition = input.addition;
    if (addition) {
      const obj = existing.log_obj;
      if (
        !existing.closed_at ||
        !obj.prior ||
        retry ||
        obj.retroactive ||
        obj.history_only ||
        !input.run_id ||
        !isLogEditable(existing) ||
        user.state_obj.receipts?.at(-1) !== (obj.receipt ?? existing.id)
      ) {
        throw new AppError('locked', 'Solo puedes añadir series al último cierre durante 24 h.', 409);
      }
      const set = addition.set;
      const outcome = resolveSyncConflict(
        obj.sets.find((s) => s.id === set.id),
        set,
        obj.deleted_ids,
      );
      if (outcome === 'replay')
        return {
          status: existing.status ?? 'solid',
          next: { deload_triggered: false, message: 'Serie ya guardada.' },
        };
      if (
        outcome !== 'insert' ||
        addition.revision !== 1 + (obj.sync_rev ?? 0) + (user.state_obj.warmup_rev ?? 0)
      )
        throw new AppError('stale_set', 'La sesión cambió. Actualiza antes de añadir la serie.', 409);
    }
    if (correction && !retry) {
      const old = existing.log_obj.sets.find((s) => s.id === correction.id);
      if (
        !old ||
        (old.revision ?? 0) !== correction.revision ||
        old.set_idx !== correction.set_idx ||
        old.ex_id !== correction.ex_id ||
        !existing.log_obj.prior ||
        user.state_obj.receipts?.at(-1) !== (existing.log_obj.receipt ?? existing.id)
      ) {
        throw new AppError('locked', 'Solo puedes corregir una serie de tu último cierre.', 409);
      }
      existing.log_obj = {
        ...existing.log_obj,
        sets: existing.log_obj.sets.map((s) =>
          s.id === correction.id
            ? {
                ...s,
                ...correction,
                source: s.source ?? correction.source,
                confirmed: true,
                revision: (s.revision ?? 0) + 1,
                late_entry: s.late_entry,
                done_at: s.done_at,
              }
            : s,
        ),
      };
    }
    if (!correction && !addition && existing.closed_at && !retry)
      return {
        status: existing.status ?? 'solid',
        next: {
          deload_triggered: false,
          message: 'Sesión guardada.',
        },
      };
    if (!retry && !isLogEditable(existing)) {
      throw new AppError('edit_locked', 'Esta sesión ya superó las 24 h de edición.', 403);
    }

    const byEx = new Map<string, SetLog[]>();
    for (const s of existing.log_obj.sets) {
      byEx.set(s.ex_id, [...(byEx.get(s.ex_id) ?? []), s]);
    }

    // Cierres interrumpidos antes de la migración. Nunca restaurar prior
    // sobre una sesión más reciente ni volver a aplicar un recibo consumido.
    if (retry) {
      const receipt = existing.log_obj.receipt ?? existing.id;
      const applied = user.state_obj.receipts?.includes(receipt);
      const superseded =
        [...byEx.keys()].some((id) => {
          const previous = user.state_obj.e1rm_map[id];
          return previous && previous.updated > date;
        }) ||
        logs.some(
          (log) =>
            log.id !== existing.id &&
            log.closed_at &&
            !log.log_obj.pending_close &&
            !log.log_obj.history_only &&
            (log.session_date > date ||
              (log.session_date === date &&
                existing.closed_at &&
                Date.parse(log.closed_at) >= Date.parse(existing.closed_at))),
        );
      if (applied || superseded) {
        await userRepo.commitClose({
          log: { ...existing, log_obj: { ...existing.log_obj, receipt, pending_close: false } },
          revision: user.state_obj.revision,
          changes: null,
        });
        return {
          status: existing.status ?? 'solid',
          next: {
            deload_triggered: false,
            message: applied
              ? 'Sesión guardada.'
              : 'Guardamos el historial y conservamos tu progreso más reciente.',
          },
        };
      }
    }

    const prior: NonNullable<SessionLog['log_obj']['prior']> = existing.log_obj.prior ?? {
      overrides: {},
      goal,
      memory: Object.fromEntries(Object.entries(user.state_obj.e1rm_map).filter(([id]) => byEx.has(id))),
      flag: user.state_obj.deload_flag,
      until: user.state_obj.deload_until,
    };
    if (existing.log_obj.prior) {
      const map = { ...user.state_obj.e1rm_map };
      for (const id of byEx.keys()) delete map[id];
      user.state_obj = {
        ...user.state_obj,
        e1rm_map: { ...map, ...prior.memory },
        deload_flag: prior.flag,
        deload_until: prior.until,
      };
    }
    const adaptive = new AdaptiveEngine({ today: date, level: user.level, goal });
    const readiness = new ReadinessEngine();
    const effortEng = adaptive.effort;

    try {
      const exCatalog = catalog(plan, exercises);
      const isDeloadSession =
        plan.plan_obj.deload_weeks.includes(week) ||
        Boolean(
          user.state_obj.deload_flag && (!user.state_obj.deload_until || date <= user.state_obj.deload_until),
        );
      const targets = buildSessionItems(
        user,
        plan,
        week,
        turn,
        date,
        isDeloadSession,
        existing,
        exercises,
        overrides,
        goal, logs,
      );
      if (addition) {
        const set = addition.set;
        const target = targets.find((t) => t.ex_id === set.ex_id && t.split !== 'previous');
        if (
          !target ||
          !missingSets(target) ||
          set.set_idx !== target.done.length + 1 ||
          target.done.some((s) => s.set_idx === set.set_idx) ||
          (target.home && set.kg !== 0)
        )
          throw new AppError('bad_slot', 'Esta serie no está pendiente. Revisa la sesión.', 409);

        // Si no se había hecho ninguna serie, esta referencia no existía al cerrar.
        const prev = user.state_obj.e1rm_map[set.ex_id];
        if (!byEx.has(set.ex_id) && prev) prior.memory[set.ex_id] = structuredClone(prev);
        const last = existing.log_obj.sets.reduce((a, b) =>
          Date.parse(a.done_at) > Date.parse(b.done_at) ? a : b,
        );
        const added = prescribedEffort(
          {
            ...set,
            source: 'web',
            confirmed: true,
            revision: 1,
            late_entry: true,
            done_at: last.done_at,
            hr_avg: undefined,
            hr_peak: undefined,
            ...(target.home ? { homeUnit: target.home.unit } : {}),
          },
          target.prediction.rir,
        );
        existing.log_obj.sets = [...existing.log_obj.sets, added];
        target.done.push(added);
      }
      if (
        !retry &&
        !existing.closed_at &&
        input.confirmedMissing !== undefined &&
        targets.reduce((n, t) => n + missingSets(t), 0) !== input.confirmedMissing
      )
        throw new AppError(
          'incomplete',
          'Las series guardadas cambiaron. Revisa el turno antes de terminar.',
          409,
        );

      // Conservar la receta de los ejercicios aún sin series, incluso si cambia el plan al cerrar.
      for (const target of targets) {
        if (target.split === 'previous' || existing.log_obj.targets?.[target.original_ex_id]) continue;
        (existing.log_obj.targets ??= {})[target.original_ex_id] = {
          plan: target.plan,
          prediction: target.prediction,
          effective_id: target.ex_id,
        };
        (existing.log_obj.swaps ??= {})[target.original_ex_id] = target.ex_id;
      }
      const basePlanItems = mergePlanItemsForTurn(plan, week, turn, exCatalog);
      const baseByOrigId = new Map(basePlanItems.map((it) => [it.ex_id, it]));

      const goals = new Map(targets.map((t) => [t.ex_id, t.prediction.rir]));
      byEx.clear();
      existing.log_obj.sets = existing.log_obj.sets.map((s) => {
        const set = prescribedEffort(s, goals.get(s.ex_id) ?? s.rir);
        byEx.set(set.ex_id, [...(byEx.get(set.ex_id) ?? []), set]);
        return set;
      });
      const nextMap: Record<string, ExerciseMemory> = { ...user.state_obj.e1rm_map };
      const perfSamples: ReadinessPerfSample[] = [];
      const returning = cycleAt(user.state_obj,date).returning;
      const check = existing.log_obj.reported ? existing.log_obj.checkin : morningCheck(user, turn, date, logs);
      const protectedDay = returning || !!existing.log_obj.retroactive ||
        dailyState(check) === 'protect' || !!check?.pain;
      const declined = new Set<string>();
      const records: string[] = [];

      const cadence = intervalsByExercise(existing.log_obj.sets.filter(validateTrainingEvidence));
      const nextOverrides: Record<string, PlanOverrideEntry> = { ...(overrides?.overrides_obj ?? {}) };
      let overridesChanged = false;
      if (prior.goal === goal)
        for (const [key, value] of Object.entries(prior.overrides ?? {})) {
          if (nextOverrides[key]?.source === 'user') continue;
          if (value) nextOverrides[key] = value;
          else delete nextOverrides[key];
          overridesChanged = true;
        }

      for (const [exId, rawSets] of byEx.entries()) {
        if (exCatalog.get(exId)?.meta_obj.home || !isStrength(exId)) continue;
        const sets = rawSets.filter(validateTrainingEvidence);
        const target = targets.find((it) => it.ex_id === exId);
        const partial = sets.length !== rawSets.length || !target || !!target.split ||
          sets.length !== target.prediction.sets || new Set(sets.map(s => s.set_idx)).size !== sets.length ||
          (target.plan.technique === 'normal' && sets.some(s => s.kg !== sets[0]?.kg));
        const painSignals = rawSets.filter(s=>s.confirmed !== false && s.confidence_level !== 'estimated')
          .flatMap(s=>validPain(s.pain) ? [s.pain] : []);
        const painAlert = painSignals.length ? Math.max(...painSignals) : null;
        const rawPrev = nextMap[exId];
        const prev = rawPrev ? { ...rawPrev } : undefined;
        if (isDeloadSession || (prev && prev.updated > date)) {
          // Conservar la señal de dolor sin aprender una caída por entrenar ligero.
          if (prev && isDeloadSession && prev.updated <= date) {
            const pain = [prev.last_pain, ...painSignals].filter(validPain);
            if (pain.length) {
              const max = Math.max(...pain);
              nextMap[exId] = { ...prev, last_pain: max, pain_guard: max >= 2 ? 2 : prev.pain_guard };
            }
          }
          continue;
        }

        if (!sets.length) {
          if (prev && painAlert !== null && painAlert >= 2) nextMap[exId] = {...prev,last_pain:painAlert,pain_guard:2};
          continue;
        }
        const updated = adaptive.updateMemory(
          prev,
          sets,
          date,
          partial || target?.split ? Infinity : (target?.prediction.sets ?? Infinity),
          target?.plan.technique,
          target ? { ...target.plan, rir: target.prediction.rir } : undefined,
          target?.prediction.kg,
          target?.prediction.reps,
          protectedDay,
        );
        if (!updated || updated === prev) continue;
        updated.intervals = [...(prev?.intervals ?? []), ...(cadence.get(exId) ?? [])].slice(-12);
        if (partial || updated.last_complete === false) {
          // Una muestra parcial no autoriza un récord, aumento, descarga ni adaptación.
          if (painAlert !== null && painAlert >= 2) {updated.last_pain = painAlert; updated.pain_guard = 2;}
          updated.drops_in_row = prev?.drops_in_row ?? 0;
          updated.stagnant_sessions = prev?.stagnant_sessions ?? 0;
          updated.last_complete = false;
          nextMap[exId] = updated;
          continue;
        }
        if (updated.pending_jump) {
          nextMap[exId] = updated;
          continue;
        }
        const sessionMax = updated.e1rm;

        if (rawPrev && rawPrev.last_complete !== false && (!rawPrev.context || rawPrev.context === updated.context) &&
            rawPrev.updated >= addDays(date,-7) && !rawPrev.provisional && !rawPrev.calibration && rawPrev.updated < date && sessionMax > 0 && !target?.split && !returning) {
          const priorSamples = rawPrev.samples.filter(s => !s.partial && !s.test);
          if (priorSamples.length && sessionMax > Math.max(...priorSamples.map((s) => s.e1rm)) + 0.01) {
            records.push(target?.name ?? exId);
          }
          // Una calibración aislada no acredita una mejora de rendimiento.
          if (new Set(priorSamples.map(s => s.date)).size >= 2) perfSamples.push({ session_e1rm: sessionMax, ewma_prev: rawPrev.ewma, sd: rawPrev.sd });
          if (sessionMax < rawPrev.ewma * DROP_TOLERANCE) declined.add(exId);
        }

        saveInferredEffort(sets, updated);
        nextMap[exId] = updated;
        // Auto-adaptar sparse diff en user_plan_overrides (solo fuera de descarga y si existe en el plan)
        if (target && !target.split && !isDeloadSession && !returning && !existing.log_obj.retroactive) {
          const baseItem = baseByOrigId.get(target.original_ex_id) ?? target.plan;
          const ovKey = turn.key + ':' + target.original_ex_id;
          const original = currentOverride(nextOverrides[ovKey] ?? nextOverrides[target.original_ex_id], date);
          if (original?.source === 'user' || (prior.goal && prior.goal !== goal)) continue;
          if (prior.overrides && !(ovKey in prior.overrides))
            prior.overrides[ovKey] = nextOverrides[ovKey] ?? null;
          const adapted = effortEng.adaptOverride({
            goal,
            baseItem,
            effectiveItem: target.plan,
            memory: updated,
            sets,
            checkin: existing.log_obj.reported ? existing.log_obj.checkin : undefined,
            existing: original,
            date,
          });
          if (adapted && JSON.stringify(adapted) !== JSON.stringify(original)) {
            nextOverrides[ovKey] = adapted;
            overridesChanged = true;
          }
        }
      }

      // Cada ejercicio cuenta una vez y contra su referencia al momento de entrenar.
      const weekDrops = new Set(declined);
      for (const other of logs) {
        if (
          other.id === existing.id || other.session_date > date ||
          !belongs(other, user.state_obj) ||
          other.week_num !== week ||
          !other.closed_at ||
          other.log_obj.pending_close ||
          other.log_obj.deload ||
          other.log_obj.retroactive
        )
          continue;
        for (const id of other.log_obj.declined ?? []) weekDrops.add(id);
      }
      const { status } = readiness.compute({
        checkin: existing.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
        reported: existing.log_obj.reported === true,
        perf: perfSamples,
      });

      const evidence = turnEvidence(
        targets,
        !isDeloadSession && !returning &&
          !existing.log_obj.segments?.length &&
          !existing.log_obj.retroactive &&
          existing.log_obj.reported === true &&
          dailyState(existing.log_obj.checkin) === 'push' &&
          status === 'fire' &&
          declined.size === 0 &&
          (!prior.goal || prior.goal === goal),
      );

      const affected = new Set([...weekDrops].flatMap(id => {
        const ex = exCatalog.get(id);
        return ex && !ex.meta_obj.home ? [primaryMuscle(ex)] : [];
      }));
      const triggerDeload =
        !isDeloadSession &&
        declined.size > 0 && affected.size >= 2 &&
        adaptive.needsDeload(
          [...declined].flatMap((id) => (nextMap[id] ? [nextMap[id]] : [])),
          weekDrops.size,
        );

      const expiredDeload = Boolean(user.state_obj.deload_until && date > user.state_obj.deload_until);

      const closedAt = existing.closed_at ?? new Date().toISOString();
      const receipt = retry ? (existing.log_obj.receipt ?? existing.id) : crypto.randomUUID();
      const outcome = await userRepo.commitClose({
        log: {
          ...existing,
          status,
          closed_at: closedAt,
          log_obj: {
            ...existing.log_obj,
            ...(turn.merged ? { merged: true, source_day_keys: turn.source_keys } : {}),
            ...closeMarker,
            deload: isDeloadSession,
            progressionProtected: protectedDay || undefined,
            declined: [...declined],
            records,
            prior,
            receipt,
            pending_close: false,
          },
        },
        revision: user.state_obj.revision,
        overrideVersion: overrides?.updated_at,
        overrides: overridesChanged ? { goal, overrides_obj: nextOverrides } : undefined,
        changes: {
          receipts: [...(user.state_obj.receipts ?? []).slice(-63), receipt],
          plan_pauses: cycleAt(user.state_obj,date).pauses,
          recentTraining: recordTurn(user.state_obj.recentTraining, {
            date, key: turn.key, closedAt, ...evidence,
            ...homeMarks(targets, isDeloadSession || returning || !!existing.log_obj.retroactive ||
              (existing.log_obj.reported === true && (dailyState(existing.log_obj.checkin) === 'protect' || existing.log_obj.checkin.pain > 0))),
          }),
          e1rm_map: nextMap,
          deload_flag: triggerDeload ? true : expiredDeload ? false : user.state_obj.deload_flag,
          deload_until: triggerDeload ? addDays(date, 7) : expiredDeload ? null : user.state_obj.deload_until,
        },
      });
      if (outcome !== 'applied')
        return {
          status,
          next: {
            deload_triggered: false,
            message:
              outcome === 'history'
                ? 'Guardamos el historial y conservamos tu progreso más reciente.'
                : 'Sesión guardada.',
          },
        };
      return {
        status,
        next: {
          deload_triggered: triggerDeload,
          message: triggerDeload
            ? 'Activamos semana ligera de recuperación por caída acumulada de rendimiento.'
            : 'Datos guardados. Tu próximo entrenamiento ya quedó ajustado.',
        },
      };
    } finally {
      adaptive.dispose();
      readiness.dispose();
    }
  },
};
