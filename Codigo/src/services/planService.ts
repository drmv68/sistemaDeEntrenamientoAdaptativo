import 'server-only';
import { canPublish } from '@/lib/access';
import { createHash } from 'node:crypto';
import { belongs, catalog } from '@/lib/cycle';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STEP_OPTIONS } from '@/config/constants';
import { EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import { BaselineEngine } from '@/engines';
import { addDays } from '@/engines/math';
import { dayKeysFor, dayLabelFor, mondayOfWeek, todayBogota, weekOf } from '@/lib/calendar';
import { parseAndValidateExcel } from '@/lib/excelPlanParser';
import { AppError } from '@/lib/http';
import { getSupabase } from '@/lib/supabase';
import { userRepo } from '@/services/userRepo';
import type { Plan, PlanCardDTO } from '@/types/contracts';

export type LightEdit =
  | { type: 'swap'; permanent?: boolean; ex_id: string; to: string }
  | { type: 'step'; ex_id: string; step: number }
  | { type: 'move_day'; from: string; to: string };

const cache = new Map<string, { plan: Plan; until: number }>();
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
    const res = await db
      .from('plans')
      .select('id,title,weeks_total,description:plan_obj->>description,archived:plan_obj->>archived')
      .order('created_at', { ascending: true });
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

    const user = await userRepo.getPublic(userId);
    const activeId = user?.state_obj.active_plan_id ?? null;
    const start = user?.state_obj.plan_start_date ?? null;
    const today = todayBogota();

    return (data ?? [])
      .map((p) => {
        const finished = Boolean(p.id === activeId && start && weekOf(start, today) > p.weeks_total);
        const active = p.id === activeId && !finished;
        return {
          archived: p.archived === 'true',
          id: p.id,
          title: p.title,
          description: String(p.description ?? ''),
          weeks_total: p.weeks_total,
          finished,
          active,
          current_week: active && start ? Math.min(p.weeks_total, weekOf(start, today)) : null,
        };
      })
      .filter((p) => !p.archived || p.active || canPublish(userId));
  },

  async archive(userId: string, id: string, archived: boolean) {
    if (!canPublish(userId))
      throw new AppError('forbidden', 'Solo administración puede archivar planes.', 403);
    const plan = await this.getPlan(id, true);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);
    // El contenido de una versión es inmutable. No modificar las inscripciones ni el historial.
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
    const parsed = parseAndValidateExcel(buffer, known);
    if (!parsed.ok || !parsed.plan) {
      throw new AppError(
        'excel_invalid',
        parsed.errors[0]
          ? `${parsed.errors[0].sheet} fila ${parsed.errors[0].row}: ${parsed.errors[0].msg}`
          : 'Excel inválido.',
        422,
      );
    }

    const db = getSupabase();
    // Cada versión conserva su propia biblioteca e incrementos.
    const original = parsed.plan.id;
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 10);
    const version = original + '-' + hash;
    if (await this.getPlan(version)) return { plan_id: version, warnings: ['Versión ya publicada.'] };
    parsed.plan.id = version;
    parsed.plan.title += ' · ' + hash.slice(0, 5);
    parsed.plan.plan_obj.exercises = parsed.exercises;
    if (parsed.exercises.length) {
      const { error } = await db
        .from('exercises')
        .upsert(parsed.exercises, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      userRepo.invalidateExerciseCache();
    }
    const { error: plErr } = await db.from('plans').insert(parsed.plan);
    if (plErr) throw plErr;

    return { plan_id: parsed.plan.id, warnings: parsed.warnings };
  },

  async selectPlan(userId: string, planId: string): Promise<{ active_plan_id: string }> {
    const [user, plan] = await Promise.all([userRepo.getPublic(userId), this.getPlan(planId, true)]);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);

    if (plan.plan_obj.archived) throw new AppError('archived', 'Esta versión está archivada.', 409);
    const today = todayBogota();
    const start = mondayOfWeek(today);
    const history = structuredClone(user.state_obj.plan_history);
    const currentOpen = history[history.length - 1];
    if (currentOpen && currentOpen.end === null) {
      currentOpen.end = today;
    }
    history.push({ plan_id: plan.id, start, end: null });

    // Conserva e1rm_map y memoria aprendida al cambiar de plan
    await userRepo.saveState(userId, {
      ...user.state_obj,
      run_id: crypto.randomUUID(),
      day_moves: {},
      temporary: undefined,
      custom_swaps: {},
      active_plan_id: plan.id,
      plan_start_date: start,
      deload_flag: false,
      deload_until: null,
      plan_history: history,
    });

    return { active_plan_id: plan.id };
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
      if (mondayOfWeek(edit.from) !== mondayOfWeek(edit.to)) {
        throw new AppError('edit_locked', 'Solo puedes mover el día dentro de la misma semana.', 400);
      }
      const agenda = await this.agenda(userId);
      if (
        !agenda.some((d) => d.date === edit.from && d.movable) ||
        !agenda.some((d) => d.date === edit.to && d.free)
      ) {
        throw new AppError('edit_locked', 'Ya tienes una sesión asignada en ese día.', 400);
      }
      state.day_moves = { ...state.day_moves, [edit.from]: edit.to };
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
    rir = 1,
  ): Promise<{ e1rm: number }> {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

    const available = await this.exercises(userId);
    if (!available.some((e) => e.id === exId)) throw new AppError('exercise', 'Ejercicio desconocido.');
    const eng = new BaselineEngine({
      sex: user.sex,
      weight_kg: user.weight_kg,
      level: user.level,
    });
    const mem = eng.fromTest(kg, reps, rir, todayBogota());
    eng.dispose();

    await userRepo.saveState(userId, {
      ...user.state_obj,
      receipts: [...(user.state_obj.receipts ?? []).slice(-63), crypto.randomUUID()],
      e1rm_map: { ...user.state_obj.e1rm_map, [exId]: mem },
    });
    return { e1rm: mem.e1rm };
  },

  async agenda(userId: string) {
    const state = (await userRepo.getPublic(userId))?.state_obj;
    if (!state?.active_plan_id || !state.plan_start_date) return [];
    const today = todayBogota();
    const monday = mondayOfWeek(today);
    const [plan, logs, base] = await Promise.all([
      this.getPlan(state.active_plan_id),
      userRepo.getLogs(userId, { from: monday }),
      userRepo.getExercises(),
    ]);
    const week = weekOf(state.plan_start_date, today);
    if (!plan || week > plan.weeks_total) return [];
    const ex = catalog(plan, base);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(monday, i);
      const turns = dayKeysFor(plan, date, state.day_moves).map((key) => ({
        key,
        label: dayLabelFor(date, key),
        started: logs.some(
          (log) =>
            belongs(log, state) &&
            log.session_date === date &&
            log.day_key === key &&
            Boolean(log.closed_at || log.log_obj.sets.length),
        ),
        exercises: (plan.plan_obj.weeks[String(week)]?.[key] ?? []).map(
          (it) => ex.get(it.ex_id)?.name ?? it.ex_id,
        ),
      }));
      const occupied = logs.some((log) => belongs(log, state) && log.session_date === date);
      const valid =
        date >= today &&
        !occupied &&
        !state.day_moves[date] &&
        !Object.values(state.day_moves).includes(date);
      return { date, turns, free: valid && !turns.length, movable: valid && turns.length > 0 };
    });
  },

  async exercises(userId: string) {
    const id = (await userRepo.getPublic(userId))?.state_obj.active_plan_id;
    const map = catalog(id ? await this.getPlan(id) : null, await userRepo.getExercises());
    return [...map.values()]
      .map(({ id, name, step_kg }) => ({ id, name, step_kg }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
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
