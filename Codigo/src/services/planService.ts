import { carryHome } from '@/engines/home';
import { familyProfile } from '@/lib/familyProfile';
import { messageCalendar } from './messages';
import { calibrationOptions } from '@/engines/calibration';
import { observe } from '@/engines/strengthShadow';
import { cycleChanges } from '@/engines/summary';
import { cycleAt } from '@/engines/returnPlan';
import { validCalibration } from '@/engines/loadChecks';
import 'server-only';
import { SAMPLES_MAX } from '@/config/constants';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STEP_OPTIONS } from '@/config/constants';
import { EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import { weeklySets } from '@/engines/VolumeMatrixEngine';
import { BaselineEngine, ScheduleAdvisorEngine, VolumeMatrixEngine } from '@/engines';
import { fatigueSignals } from '@/engines/fatigue';
import { trainingInsights } from '@/engines/insights';
import { addDays } from '@/engines/math';
import { canPublish } from '@/lib/access';
import {
  dayLabelFor,
  mondayOfWeek,
  resolveWeekTurns,
  todayBogota,
} from '@/lib/calendar';
import { belongs, catalog } from '@/lib/cycle';
import { explainExcel, parseAndValidateExcel } from '@/lib/excelPlanParser';
import { AppError } from '@/lib/http';
import { getSupabase } from '@/lib/supabase';
import { userRepo } from '@/services/userRepo';
import type { Plan, PlanCardDTO, PlanGoal, PlanItem, TurnMove, TurnMoveMode } from '@/types/contracts';

export type LightEdit =
  | { type: 'swap'; permanent?: boolean; ex_id: string; to: string }
  | { type: 'step'; ex_id: string; step: number }
  | { type: 'move_day'; from: string; to: string }
  | {
      type: 'move_turn';
      from_date: string;
      from_key: string;
      to_date: string;
      to_key?: string;
      mode: TurnMoveMode;
      slot?: 'am' | 'pm';
    }
  | { type: 'revert_override'; key: string };

const cache = new Map<string, { plan: Plan; until: number }>();

function combineTurnItems(plan: Plan, week: number, sourceKeys: readonly string[]): PlanItem[] {
  const weekDays = plan.plan_obj.weeks[String(week)] ?? {};
  const byEx = new Map<string, PlanItem>();
  for (const key of sourceKeys) {
    for (const item of weekDays[key] ?? []) {
      const prev = byEx.get(item.ex_id);
      if (!prev || item.sets > prev.sets) byEx.set(item.ex_id, item);
    }
  }
  return [...byEx.values()].sort((a, b) => a.order - b.order);
}

export const planService = {
  async getPlan(planId: string, fresh = false): Promise<Plan | null> {
    const saved = cache.get(planId);
    if (!fresh && saved && saved.until > Date.now()) return saved.plan;
    const db = getSupabase();
    const { data, error } = await db
      .from('plans')
      .select('id,title,weeks_total,plan_obj')
      .eq('id', planId)
      .maybeSingle();
    if (error) throw error;
    if (data) {
      if (cache.size >= 12) cache.delete(cache.keys().next().value!);
      cache.set(planId, { plan: data as Plan, until: Date.now() + 300_000 });
    }
    return (data as Plan | null) ?? null;
  },

  async list(userId: string): Promise<PlanCardDTO[]> {
    const db = getSupabase();
    const [user, res] = await Promise.all([
      userRepo.getPublic(userId),
      db
        .from('plans')
        .select('id,title,weeks_total,description:plan_obj->>description,archived:plan_obj->>archived')
        .order('created_at', { ascending: true }),
    ]);
    if (res.error) throw res.error;
    let data = res.data;

    if ((!data || data.length === 0) && canPublish(userId)) {
      await this.seedDefaults();
      const retry = await db
        .from('plans')
        .select('id,title,weeks_total,description:plan_obj->>description,archived:plan_obj->>archived')
        .order('created_at', { ascending: true });
      if (retry.error) throw retry.error;
      data = retry.data ?? [];
    }

    const activeId = user?.state_obj.active_plan_id ?? null;
    const start = user?.state_obj.plan_start_date ?? null;
    const overrides = activeId ? await userRepo.getPlanOverrides(userId, activeId) : null;
    const activeGoal: PlanGoal = overrides?.goal ?? user?.state_obj.active_goal ?? 'muscle';
    const today = todayBogota();

    return (data ?? [])
      .map((p) => {
        const finished = Boolean(p.id === activeId && start && cycleAt(user!.state_obj, today).week > p.weeks_total);
        const active = p.id === activeId && !finished;
        return {
          archived: p.archived === 'true',
          id: p.id,
          title: p.title,
          description: String(p.description ?? ''),
          weeks_total: p.weeks_total,
          finished,
          active,
          current_week: active && start ? Math.min(p.weeks_total, cycleAt(user!.state_obj, today).week) : null,
          ...(active ? { goal: activeGoal, bodyweight: !!user?.state_obj.active_bodyweight } : {}),
        };
      })
      .filter((p) => !p.archived || p.active || canPublish(userId));
  },

  async archive(userId: string, id: string, archived: boolean) {
    if (!canPublish(userId))
      throw new AppError('forbidden', 'Solo administración puede archivar planes.', 403);
    const plan = await this.getPlan(id, true);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);
    const { error } = await getSupabase()
      .from('plans')
      .update({ plan_obj: { ...plan.plan_obj, archived } })
      .eq('id', id);
    if (error) throw error;
    cache.delete(id);
    return { archived };
  },

  async importExcel(buffer: Buffer): Promise<{ plan_id: string; warnings: string[] }> {
    const known = await userRepo.getExercises();
    let parsed;
    try {
      parsed = parseAndValidateExcel(buffer, known);
    } catch {
      throw new AppError(
        'excel_invalid',
        'No pudimos abrir el archivo. Guarda una copia en formato .xlsx y vuelve a intentarlo.',
        422,
      );
    }
    if (!parsed.ok || !parsed.plan) {
      throw new AppError(
        'excel_invalid',
        parsed.errors.slice(0, 5).map(explainExcel).join('\n') || 'Revisa las hojas del archivo.',
        422,
      );
    }

    const db = getSupabase();
    const original = parsed.plan.id;
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 10);
    const version = original + '-' + hash;
    if (await this.getPlan(version)) return { plan_id: version, warnings: ['Versión ya publicada.'] };
    parsed.plan.id = version;
    parsed.plan.title += ' · ' + hash.slice(0, 5);
    parsed.plan.plan_obj.exercises = parsed.exercises;
    // La tabla de cargas externas exige valores positivos. Las variantes corporales
    // pertenecen al catálogo de la versión, que ya se guarda en plan_obj.exercises.
    const weighted = parsed.exercises.filter(ex => !ex.meta_obj.home);
    if (weighted.length) {
      const { error } = await db
        .from('exercises')
        .upsert(weighted, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      userRepo.invalidateExerciseCache();
    }
    const { error: plErr } = await db.from('plans').insert(parsed.plan);
    if (plErr) throw plErr;

    return { plan_id: parsed.plan.id, warnings: parsed.warnings };
  },

  /**
   * Activa o reinicia un plan desde cero (semana 1, limpia calendario y overrides del ciclo),
   * PERO conserva e1rm_map y RIR aprendido globalmente para que la semana 1 arranque calibrada.
   */
  async selectPlan(
    userId: string,
    planId: string,
    goal: PlanGoal = 'muscle',
  ): Promise<{ active_plan_id: string; goal: PlanGoal }> {
    const [user, plan] = await Promise.all([userRepo.getPublic(userId), this.getPlan(planId, true)]);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);

    if (plan.plan_obj.archived) throw new AppError('archived', 'Esta versión está archivada.', 409);
    const today = todayBogota();
    const start = today;
    const history = structuredClone(user.state_obj.plan_history);
    const currentOpen = history[history.length - 1];
    const [prior,logs] = await Promise.all([
      userRepo.getPlanOverrides(userId,plan.id),
      currentOpen && !currentOpen.end ? userRepo.getLogs(userId,{from:currentOpen.start,progressOnly:true}) : [],
    ]);
    const manual = Object.fromEntries(Object.entries(prior?.overrides_obj ?? {}).filter(([,v])=>v.source==='user'));
    if (currentOpen && currentOpen.end === null) {
      const done = logs.filter(l=>belongs(l,user.state_obj) && l.closed_at && !l.log_obj.pending_close && l.log_obj.sets.length);
      currentOpen.strengthChangePct = cycleChanges(done);
      currentOpen.sessions = done.length;
      currentOpen.weeksTrained = new Set(done.map(l=>l.week_num)).size;
      currentOpen.end = today;
    }
    history.push({ plan_id: plan.id, start, end: null, goal });

    await userRepo.saveState(userId, {
      ...user.state_obj,
      run_id: crypto.randomUUID(),
      homeCarry: carryHome(user.state_obj),
      recentTraining: [],
      active_goal: goal,
      day_moves: {},
      turn_moves: [],
      temporary: undefined,
      custom_swaps: {},
      active_plan_id: plan.id,
      active_bodyweight: !!plan.plan_obj.bodyweight,
      plan_start_date: start,
      plan_pauses: [],
      deload_flag: false,
      deload_until: null,
      plan_history: history,
    });

    await userRepo.savePlanOverrides({
      user_id: userId,
      plan_id: plan.id,
      goal,
      overrides_obj: manual,
    });

    return { active_plan_id: plan.id, goal };
  },

  /**
   * Cambia el objetivo a mitad de camino SIN reiniciar semana ni perder progreso.
   * Solo actualiza el motor adaptativo para los días y semanas restantes.
   */
  async updateGoal(userId: string, goal: PlanGoal): Promise<{ goal: PlanGoal }> {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    const planId = user.state_obj.active_plan_id;
    if (!planId) throw new AppError('no_plan', 'Activa un plan primero para elegir un objetivo.', 400);

    const current = await userRepo.getPlanOverrides(userId, planId);
    const cleaned = Object.fromEntries(
      Object.entries(current?.overrides_obj ?? {}).filter(([, ov]) => {
        if (ov.source !== 'auto') return true;
        if (ov.goal) return ov.goal === goal;
        return !ov.reason?.startsWith('Objetivo ');
      }),
    );
    await userRepo.savePlanOverrides({
      user_id: userId,
      plan_id: planId,
      goal,
      overrides_obj: cleaned,
    });

    // Releer estado fresco por si savePlanOverrides usó respaldo en state_obj
    const fresh = await userRepo.getPublic(userId);
    if (fresh && fresh.state_obj.active_goal !== goal) {
      await userRepo.saveState(userId, { ...fresh.state_obj, active_goal: goal, homeCarry: carryHome(fresh.state_obj), recentTraining: [] });
    }
    return { goal };
  },

  async adviseMove(userId: string, fromDate: string, fromKey: string) {
    const user = await userRepo.getPublic(userId);
    if (!user?.state_obj.active_plan_id || !user.state_obj.plan_start_date) {
      throw new AppError('no_plan', 'No tienes un plan activo.', 400);
    }
    const plan = await this.getPlan(user.state_obj.active_plan_id);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);

    const today = todayBogota();
    const monday = mondayOfWeek(fromDate);
    if (monday !== mondayOfWeek(today)) {
      throw new AppError('edit_locked', 'Solo puedes reorganizar turnos de la semana actual.', 400);
    }
    const week = cycleAt(user.state_obj, today).week;
    const [logs, base] = await Promise.all([
      userRepo.getLogs(userId, { from: addDays(today, -60) }),
      userRepo.getExercises(),
    ]);
    const exMap = catalog(plan, base);
    const weekMap = resolveWeekTurns(plan, monday, user.state_obj.day_moves, user.state_obj.turn_moves ?? []);

    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      const turns = (weekMap.get(date) ?? []).map((t) => ({
        key: t.key,
        label: dayLabelFor(date, t.key, t.slot, t.merged),
        slot: t.slot,
        started: logs.some(
          (log) =>
            belongs(log, user.state_obj) &&
            log.session_date === date &&
            log.day_key === t.key &&
            Boolean(log.closed_at || log.log_obj.watch_started || log.log_obj.sets.length),
        ),
        items: combineTurnItems(plan, cycleAt(user.state_obj, date).week, t.source_keys),
      }));
      return { date, turns };
    });

    const planLogs = logs.filter((l) => belongs(l, user.state_obj));
    const insights = trainingInsights(planLogs, 0);
    const lateFatigue = fatigueSignals(planLogs, plan.plan_obj.deload_weeks).length > 0;

    const matrix = new VolumeMatrixEngine({
      exercises: [...exMap.values()],
      priority: plan.plan_obj.priority,
    });
    const high = matrix
      .compute(weeklySets(planLogs, week))
      .filter((v) => v.alert === 'high')
      .map((v) => v.muscle);
    matrix.dispose();
    const advisor = new ScheduleAdvisorEngine({
      high,
      exercises: exMap,
      priority: plan.plan_obj.priority,
      intervalSec: insights.interval,
      shifts: insights.shifts,
      hasLateFatigue: lateFatigue,
    });
    const advice = advisor.compute({ week: weekDays.filter(d => d.date >= user.state_obj.plan_start_date!), from_date: fromDate, from_key: fromKey });
    advisor.dispose();
    return advice;
  },

  async lightEdit(userId: string, edit: LightEdit): Promise<{ ok: true }> {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    const state = { ...user.state_obj };

    if (edit.type === 'swap') {
      const exMap = catalog(
        state.active_plan_id ? await this.getPlan(state.active_plan_id) : null,
        await userRepo.getExercises(),
      );
      const orig = exMap.get(edit.ex_id);
      if (!orig) throw new AppError('ex_not_found', 'Ejercicio no encontrado.', 404);
      if (!exMap.has(edit.to) || (edit.to !== edit.ex_id && !orig.meta_obj.substitutes.includes(edit.to))) {
        throw new AppError('swap_not_allowed', 'Solo puedes elegir un sustituto permitido.', 400);
      }
      const date = todayBogota();
      const swaps = {
        ...(state.temporary?.date === date ? state.temporary.swaps : {}),
        [edit.ex_id]: edit.to,
      };
      state.temporary = { date, swaps };
      if (edit.permanent) state.custom_swaps = { ...state.custom_swaps, [edit.ex_id]: edit.to };
    } else if (edit.type === 'step') {
      if (!(STEP_OPTIONS as readonly number[]).includes(edit.step)) {
        throw new AppError('edit_locked', 'Salto de peso no permitido.', 400);
      }
      state.step_overrides = { ...state.step_overrides, [edit.ex_id]: edit.step };
    } else if (edit.type === 'move_day') {
      if (edit.to < (state.plan_start_date ?? todayBogota()) || mondayOfWeek(edit.from) !== mondayOfWeek(edit.to)) {
        throw new AppError('edit_locked', 'Solo puedes mover el día dentro de la misma semana.', 400);
      }
      const agenda = await this.agenda(userId);
      if (
        !agenda.some((d) => d.date === edit.from && d.movable && d.turns.every(t => !t.started)) ||
        !agenda.some((d) => d.date === edit.to && d.free)
      ) {
        throw new AppError('edit_locked', 'Ya tienes una sesión asignada en ese día.', 400);
      }
      state.day_moves = { ...state.day_moves, [edit.from]: edit.to };
    } else if (edit.type === 'move_turn') {
      const monday = mondayOfWeek(edit.from_date);
      if (monday !== mondayOfWeek(edit.to_date)) {
        throw new AppError('edit_locked', 'Solo puedes reorganizar turnos dentro de la misma semana.', 400);
      }
      const agenda = await this.agenda(userId);
      const srcDay = agenda.find((d) => d.date === edit.from_date);
      const srcTurn = srcDay?.turns.find((t) => t.key === edit.from_key);
      if (!srcTurn || srcTurn.started) {
        throw new AppError('edit_locked', 'Ese turno ya comenzó o no está disponible para mover.', 400);
      }
      const dstDay = agenda.find((d) => d.date === edit.to_date);
      if (!dstDay) throw new AppError('edit_locked', 'Fecha destino fuera de esta semana.', 400);

      if (!state.plan_start_date || edit.to_date < state.plan_start_date ||
          (edit.from_date === edit.to_date && (edit.mode !== 'swap' || edit.to_key === edit.from_key)))
        throw new AppError('edit_locked', 'Elige otro turno dentro del plan.');
      if (edit.mode === 'move' && dstDay.turns.length > 0) {
        throw new AppError(
          'edit_locked',
          'El destino está ocupado. Elige Intercambiar, Doble jornada o Unir.',
          400,
        );
      }
      if (edit.mode === 'double' && dstDay.turns.length !== 1) {
        throw new AppError('edit_locked', 'Para una doble jornada elige un día con un solo turno.', 400);
      }
      if (edit.mode === 'swap' || edit.mode === 'merge') {
        const dstTurn = dstDay.turns.find((t) => t.key === edit.to_key);
        if (!dstTurn) throw new AppError('edit_locked', 'La agenda cambió. Elige de nuevo el turno destino.');
        if (dstTurn.started) {
          throw new AppError('edit_locked', 'El turno destino ya tiene series registradas.', 400);
        }
      }

      const nextMove: TurnMove = {
        id: crypto.randomUUID(),
        week_monday: monday,
        from_date: edit.from_date,
        from_key: edit.from_key,
        to_date: edit.to_date,
        ...(edit.to_key ? { to_key: edit.to_key } : {}),
        mode: edit.mode,
        ...(edit.slot ? { slot: edit.slot } : {}),
      };
      // Mantener solo movimientos de las últimas 2 semanas para no engordar state_obj
      const recent = (state.turn_moves ?? []).filter((m) => m.week_monday >= addDays(monday, -7));
      state.turn_moves = [...recent, nextMove];
    } else if (edit.type === 'revert_override') {
      const planId = state.active_plan_id;
      if (!planId) throw new AppError('no_plan', 'No hay plan activo.', 400);
      const current = await userRepo.getPlanOverrides(userId, planId);
      if (current && edit.key in current.overrides_obj) {
        const nextObj = { ...current.overrides_obj };
        delete nextObj[edit.key];
        await userRepo.savePlanOverrides({ ...current, overrides_obj: nextObj });
      }
      return { ok: true };
    } else {
      throw new AppError('edit_locked', 'Edición no permitida por reglas del sistema.', 400);
    }

    await userRepo.saveState(userId, state);
    return { ok: true };
  },

  async calibrate(
    userId: string,
    exId: string,
    kg: number,
    reps: number,
    reportedRir?: number,
  ): Promise<{ e1rm: number }> {
    const rir = reportedRir ?? 1;
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

    const active = user.state_obj.active_plan_id;
    const [plan, base] = await Promise.all([active ? this.getPlan(active) : null, userRepo.getExercises()]);
    if (plan?.plan_obj.bodyweight || user.state_obj.active_bodyweight)
      throw new AppError('calibration','Tu plan en casa no necesita calibración con pesas.');
    const exercise = catalog(plan, base).get(exId);
    if (!exercise) throw new AppError('exercise', 'Ejercicio desconocido.');
    if (exercise.meta_obj?.home) throw new AppError('calibration', 'Este ejercicio se practica sin kilos.');
    const reference = Math.max(user.weight_kg * exercise.base_ratio, user.state_obj.e1rm_map[exId]?.last_kg ?? 0);
    if (!validCalibration(kg, reps, rir, reference))
      throw new AppError('calibration', 'Revisa el peso en kilos y las repeticiones. No cambiamos tu marca.');
    const eng = new BaselineEngine({
      sex: user.sex,
      weight_kg: user.weight_kg,
      level: user.level,
    });
    const mem = eng.fromTest(kg, reps, rir, todayBogota());
    const previous = user.state_obj.e1rm_map[exId];
    mem.calibration = true;
    mem.samples[0]!.test = true;
    mem.shadow = observe(previous?.shadow,mem.updated,kg,reps,reportedRir);
    if (previous) {
      mem.samples = [...previous.samples, ...mem.samples].slice(-SAMPLES_MAX);
      mem.learned_rir = previous.learned_rir;
      mem.intervals = previous.intervals;
      mem.last_pain = previous.last_pain;
      mem.pain_guard = previous.pain_guard;
    }
    eng.dispose();

    await userRepo.saveState(userId, {
      ...user.state_obj,
      receipts: [...(user.state_obj.receipts ?? []).slice(-63), crypto.randomUUID()],
      e1rm_map: { ...user.state_obj.e1rm_map, [exId]: mem },
    });
    return { e1rm: mem.e1rm };
  },

  async agenda(userId: string, full = false) {
    const user = await userRepo.getPublic(userId);
    const state = user?.state_obj;
    if (!state?.active_plan_id || !state.plan_start_date) return [];
    const today = todayBogota();
    const monday = mondayOfWeek(today);
    const [plan, logs, base] = await Promise.all([
      this.getPlan(state.active_plan_id),
      userRepo.getLogs(userId, { from: monday, progressOnly: true }),
      userRepo.getExercises(),
    ]);
    const {week, pauses} = cycleAt(state, today);
    if (!plan || week > plan.weeks_total) return [];
    const ex = catalog(plan, base);
    const projected = {plan_start_date: state.plan_start_date, plan_pauses: pauses, recentTraining: []};
    const phrase = full ? messageCalendar(userId, familyProfile(userId, state.family_profile_id), user?.created_at) : null;
    const length = full ? (plan.weeks_total - week + 2) * 7 : 7;
    let schedule: ReturnType<typeof resolveWeekTurns> = new Map();
    return Array.from({ length }, (_, i) => {
      const date = addDays(monday, i);
      if (i % 7 === 0) schedule = resolveWeekTurns(plan, date, state.day_moves, state.turn_moves);
      const dayWeek = cycleAt(date > today ? projected : state, date).week;
      const resolved = date < state.plan_start_date! || dayWeek > plan.weeks_total ? [] : schedule.get(date) ?? [];
      const message = resolved.length ? phrase?.(date) : undefined;
      const turns = resolved.map((t) => {
        const started = logs.some(
          (log) =>
            belongs(log, state) &&
            log.session_date === date &&
            log.day_key === t.key &&
            Boolean(log.closed_at || log.log_obj.watch_started || log.log_obj.sets.length),
        );
        const items = combineTurnItems(plan, dayWeek, t.source_keys);
        const origins = Object.entries(plan.plan_obj.schedule).filter(([, keys]) => keys.includes(t.key));
        const originalDate = origins.length === 1 ? addDays(mondayOfWeek(date), Number(origins[0]![0]) - 1) : date;
        return {
          ...(full ? { message, originalDate } : {}),
          key: t.key,
          label: dayLabelFor(date, t.key, t.slot, t.merged),
          slot: t.slot,
          merged: t.merged,
          started,
          retroactive_eligible: date <= today && !started && items.length > 0,
          exercises: items.map((it) => ex.get(state.custom_swaps[it.ex_id] ?? it.ex_id)?.name ?? it.ex_id),
        };
      });
      const occupied = logs.some((log) => belongs(log, state) && log.session_date === date);
      const valid =
        date >= today &&
        !occupied &&
        !state.day_moves[date] &&
        !Object.values(state.day_moves).includes(date);
      return {
        date,
        turns,
        free: valid && !turns.length,
        movable: turns.some((t) => !t.started) && date >= today,
      };
    }).filter(d => !full || (d.date >= today && d.turns.length > 0));
  },

  async exercises(userId: string, calibration = false) {
    const state = (await userRepo.getPublic(userId))?.state_obj;
    const id = state?.active_plan_id;
    const [plan, base] = await Promise.all([id ? this.getPlan(id) : null, userRepo.getExercises()]);
    if (calibration && (state?.active_bodyweight || plan?.plan_obj.bodyweight)) return [];
    const all = catalog(plan, base);
    const options = calibrationOptions(plan, all, state?.e1rm_map ?? {});
    if (!calibration) return options;
    return options.filter(o => !all.get(o.id)?.meta_obj?.home)
      .map(o => ({ ...o, estimate: state?.e1rm_map[o.id]?.e1rm }));
  },

  async seedDefaults(): Promise<void> {
    const db = getSupabase();
    const { error: exErr } = await db
      .from('exercises')
      .upsert(EXERCISE_CATALOG, { onConflict: 'id', ignoreDuplicates: true });
    if (exErr) throw exErr;
    userRepo.invalidateExerciseCache();

    const dir = join(process.cwd(), 'data', 'plans');
    if (!existsSync(dir)) throw new AppError('no_excel', 'No se encontraron los Excel del despliegue.');

    const files = readdirSync(dir).filter((f) => f.endsWith('.xlsx'));
    if (!files.length) throw new AppError('no_excel', 'No hay archivos Excel.');
    for (const file of files) {
      await this.importExcel(readFileSync(join(dir, file)));
    }
  },
};
