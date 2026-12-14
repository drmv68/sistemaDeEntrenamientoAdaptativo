import 'server-only';
import { createHash } from 'node:crypto';
import { catalog } from '@/lib/cycle';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STEP_OPTIONS } from '@/config/constants';
import { EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import { BaselineEngine } from '@/engines';
import { mondayOfWeek, todayBogota, weekOf } from '@/lib/calendar';
import { parseAndValidateExcel } from '@/lib/excelPlanParser';
import { AppError } from '@/lib/http';
import { getSupabase } from '@/lib/supabase';
import { userRepo } from '@/services/userRepo';
import type { Plan, PlanCardDTO } from '@/types/contracts';

export type LightEdit =
  | { type: 'swap'; ex_id: string; to: string }
  | { type: 'step'; ex_id: string; step: number }
  | { type: 'move_day'; from: string; to: string };

export const planService = {
  async getPlan(planId: string): Promise<Plan | null> {
    const db = getSupabase();
    const { data, error } = await db
      .from('plans')
      .select('id,title,weeks_total,plan_obj')
      .eq('id', planId)
      .maybeSingle();
    if (error) throw error;
    return (data as Plan | null) ?? null;
  },

  async list(userId: string): Promise<PlanCardDTO[]> {
    const db = getSupabase();
    const res = await db
      .from('plans')
      .select('id,title,weeks_total,plan_obj')
      .order('created_at', { ascending: true });
    if (res.error) throw res.error;
    let data = res.data;

    if (!data || data.length === 0) {
      await this.seedDefaults();
      const retry = await db
        .from('plans')
        .select('id,title,weeks_total,plan_obj')
        .order('created_at', { ascending: true });
      if (retry.error) throw retry.error;
      data = retry.data ?? [];
    }

    const user = await userRepo.getPublic(userId);
    const activeId = user?.state_obj.active_plan_id ?? null;
    const start = user?.state_obj.plan_start_date ?? null;
    const today = todayBogota();

    return (data as Plan[]).map((p) => {
      const finished = Boolean(p.id===activeId && start && weekOf(start,today)>p.weeks_total);
      const active = p.id === activeId && !finished;
      return {
        id: p.id,
        title: p.title,
        description: p.plan_obj.description ?? '',
        weeks_total: p.weeks_total,
        finished, active,
        current_week: active && start ? Math.min(p.weeks_total, weekOf(start, today)) : null,
      };
    });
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
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0,10);
    const version = original + '-' + hash;
    if (await this.getPlan(version)) return {plan_id:version,warnings:['Versión ya publicada.']};
    parsed.plan.id = version;
    parsed.plan.title += ' · ' + hash.slice(0,5);
    parsed.plan.plan_obj.exercises = parsed.exercises;
    if (parsed.exercises.length) {
      const {error} = await db.from('exercises').upsert(parsed.exercises,{onConflict:'id',ignoreDuplicates:true});
      if(error) throw error;
      userRepo.invalidateExerciseCache();
    }
    const { error: plErr } = await db.from('plans').insert(parsed.plan);
    if (plErr) throw plErr;

    return { plan_id: parsed.plan.id, warnings: parsed.warnings };
  },

  async selectPlan(userId: string, planId: string): Promise<{ active_plan_id: string }> {
    const [user, plan] = await Promise.all([userRepo.getPublic(userId), this.getPlan(planId)]);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    if (!plan) throw new AppError('plan_not_found', 'Plan no encontrado.', 404);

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
      const exMap = catalog(state.active_plan_id ? await this.getPlan(state.active_plan_id) : null,
        await userRepo.getExercises());
      const orig = exMap.get(edit.ex_id);
      if (!orig) throw new AppError('ex_not_found', 'Ejercicio no encontrado.', 404);
      if (!orig.meta_obj.substitutes.includes(edit.to)) {
        throw new AppError('swap_not_allowed', 'Solo puedes elegir un sustituto permitido.', 400);
      }
      state.custom_swaps = { ...state.custom_swaps, [edit.ex_id]: edit.to };
    } else if (edit.type === 'step') {
      if (!(STEP_OPTIONS as readonly number[]).includes(edit.step)) {
        throw new AppError('edit_locked', 'Salto de peso no permitido.', 400);
      }
      state.step_overrides = { ...state.step_overrides, [edit.ex_id]: edit.step };
    } else if (edit.type === 'move_day') {
      if (mondayOfWeek(edit.from) !== mondayOfWeek(edit.to)) {
        throw new AppError('edit_locked', 'Solo puedes mover el día dentro de la misma semana.', 400);
      }
      if (Object.values(state.day_moves).includes(edit.to)) {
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
    if (!available.some(e => e.id===exId)) throw new AppError('exercise','Ejercicio desconocido.');
    const eng = new BaselineEngine({
      sex: user.sex,
      weight_kg: user.weight_kg,
      level: user.level,
    });
    const mem = eng.fromTest(kg, reps, rir, todayBogota());
    eng.dispose();

    await userRepo.saveState(userId, {
      ...user.state_obj,
      e1rm_map: { ...user.state_obj.e1rm_map, [exId]: mem },
    });
    return { e1rm: mem.e1rm };
  },

  async exercises(userId:string) {
    const id = (await userRepo.getPublic(userId))?.state_obj.active_plan_id;
    const map = catalog(id ? await this.getPlan(id) : null,await userRepo.getExercises());
    return [...map.values()].map(({id,name,step_kg})=>({id,name,step_kg})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  },

  async seedDefaults(): Promise<void> {
    const db = getSupabase();
    const { error: exErr } = await db
      .from('exercises')
      .upsert(EXERCISE_CATALOG, { onConflict: 'id', ignoreDuplicates:true });
    if (exErr) throw exErr;
    userRepo.invalidateExerciseCache();

    const dir = join(process.cwd(), 'data', 'plans');
    if (!existsSync(dir)) return;

    for(const file of readdirSync(dir).filter(f=>f.endsWith('.xlsx'))) {
      await this.importExcel(readFileSync(join(dir,file)));
    }
  },
};
