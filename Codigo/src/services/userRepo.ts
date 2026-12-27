import { BODY_WEIGHTS_MAX } from '@/config/constants';
import { todayBogota } from '@/lib/calendar';
import { namePattern, MAX_MATCHES } from '@/lib/login';
import 'server-only';
import { validBelief } from '@/engines/strengthShadow';
import { storageKey } from '@/lib/cycle';
import { AppError } from '@/lib/http';
function conflict(): never {
  throw new AppError('conflict', 'Otro cambio se guardó primero. Vuelve a sincronizar.', 409);
}
import { EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import { getSupabase } from '@/lib/supabase';
import {
  emptyUserState,
  type Exercise,
  type PlanGoal,
  type PlanOverrideEntry,
  type SessionLog,
  type UserPlanOverrides,
  type UserPublic,
  type UserRow,
  type UserState,
} from '@/types/contracts';

const EXERCISE_TTL_MS = 5 * 60_000;
let exCache: { at: number; map: Map<string, Exercise> } | null = null;

function realDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value;
}

export function mergeState(raw: Partial<UserState> | null | undefined): UserState {
  const state = { ...emptyUserState(), ...(raw ?? {}) };
  if (state.plan_start_date && !realDate(state.plan_start_date))
    throw new AppError('invalid_calendar','Revisa la fecha de inicio del plan antes de guardar.',409);
  state.body_weights = (Array.isArray(state.body_weights) ? state.body_weights : [])
    .filter(w=>realDate(w?.date) && Number.isFinite(w.kg) && w.kg>0).slice(-BODY_WEIGHTS_MAX);
  state.e1rm_map = Object.fromEntries(Object.entries(state.e1rm_map ?? {}).map(([id,m])=>{
    if (!m || !realDate(m.updated) || ![m.ewma,m.e1rm,m.last_kg].every(v=>Number.isFinite(v) && v>=0))
      throw new AppError('invalid_memory','Revisa el historial de fuerza antes de guardar.',409);
    const samples = (Array.isArray(m.samples) ? m.samples : [])
      .filter(s=>realDate(s?.date) && Number.isFinite(s.e1rm) && s.e1rm>0);
    const responses = Array.isArray(m.responses) ? m.responses.filter(r=>realDate(r?.date) &&
      Number.isFinite(r.kg) && r.kg>0 && Number.isInteger(r.done) && r.done>0 &&
      Number.isInteger(r.target) && r.target>0).slice(-6) : undefined;
    return [id,{...m,samples,responses, slope:Number.isFinite(m.slope)?m.slope:0,
      sd:Number.isFinite(m.sd)?m.sd:0, shadow:validBelief(m.shadow)?m.shadow:undefined}];
  }));
  if (state.watch) {
    const { platform, auto_sync, device_name } = state.watch;
    state.watch = { platform, auto_sync, device_name };
  }
  return state;
}

function toUserRow(row: Record<string, unknown>): UserPublic {
  return {
    ...(row as unknown as UserPublic),
    weight_kg: Number(row.weight_kg),
    height_cm: row.height_cm !== null ? Number(row.height_cm) : null,
    state_obj: mergeState(row.state_obj as Partial<UserState>),
  };
}

function upsertBodyWeight(
  list: readonly { date: string; kg: number }[],
  date: string,
  kg: number,
): { date: string; kg: number }[] {
  const next = list.filter((entry) => entry.date !== date);
  next.push({ date, kg });
  next.sort((a, b) => a.date.localeCompare(b.date));
  return next.slice(-BODY_WEIGHTS_MAX);
}

export const userRepo = {
  async findLogin(input: string): Promise<Pick<UserRow, 'id' | 'name' | 'sex' | 'pass_hash'>[]> {
    const db = getSupabase();
    const columns = 'id,name,sex,pass_hash';
    const direct = await db.from('users').select(columns).eq('id', input).maybeSingle();
    if (direct.error) throw direct.error;
    if (direct.data) return [direct.data];
    const pattern = namePattern(input);
    if (!pattern) return [];
    const matches = await db
      .from('users')
      .select(columns)
      .filter('name', 'imatch', pattern)
      .limit(MAX_MATCHES + 1);
    if (matches.error) throw matches.error;
    return matches.data ?? [];
  },

  async getPublic(id: string): Promise<UserPublic | null> {
    const { data, error } = await getSupabase()
      .from('users')
      .select('id,name,sex,weight_kg,height_cm,level,state_obj,created_at')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? toUserRow(data) : null;
  },

  async updateProfile(
    id: string,
    patch: { weight_kg?: number; height_cm?: number | null; date?: string },
    current?: UserPublic,
  ) {
    const user = current ?? (await this.getPublic(id));
    if (!user || user.id !== id) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    const date = patch.date ?? todayBogota();
    if (date > todayBogota()) throw new AppError('invalid_date', 'La fecha no puede ser futura.', 400);
    const state = user.state_obj;
    const body_weights =
      patch.weight_kg === undefined
        ? state.body_weights
        : upsertBodyWeight(state.body_weights, date, patch.weight_kg);
    const weight_kg = patch.weight_kg === undefined ? user.weight_kg : body_weights.at(-1)!.kg;
    const height_cm = patch.height_cm === undefined ? user.height_cm : patch.height_cm;
    // Una única actualización condicional impide separar el perfil de su historial.
    await this.saveState(id, { ...state, body_weights }, { weight_kg, height_cm });
    return { weight_kg, height_cm, level: user.level };
  },

  async saveState(
    id: string,
    state: UserState,
    measures?: Pick<UserPublic, 'weight_kg' | 'height_cm'>,
  ): Promise<void> {
    const db = getSupabase();
    const query = db
      .from('users')
      .update({ ...measures, state_obj: { ...state, revision: crypto.randomUUID() } })
      .eq('id', id);
    const { data, error } = await (
      state.revision
        ? query.eq('state_obj->>revision', state.revision)
        : query.is('state_obj->>revision', null)
    )
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) conflict();
  },

  // La agenda solo necesita saber si hay actividad, incluso si el reloj aún no guardó la primera serie.
  async agendaMarks(userId: string, planId: string, run: string | undefined, from: string) {
    const { data, error } = await getSupabase().from('logs')
      .select('session_date,day_key,closed_at,run:log_obj->>run_id,started:log_obj->watch_started,first:log_obj->sets->0->>ex_id')
      .eq('user_id',userId).eq('plan_id',planId).gte('session_date',from);
    if (error) throw error;
    const marks = new Map<string, Set<string>>();
    for (const row of data ?? []) {
      if ((row.run ?? undefined) !== run) continue;
      const keys = marks.get(row.session_date) ?? new Set<string>();
      if (row.closed_at || row.started === true || row.first)
        keys.add(run ? row.day_key.split('@')[0]! : row.day_key);
      marks.set(row.session_date, keys);
    }
    return marks;
  },

  async earlierVisits(userId:string, planId:string, run:string|undefined, start:string, before:string) {
    const visits: import('@/engines/adherence').Visit[] = [];
    const db = getSupabase();
    for (let offset=0; ; offset+=250) {
      const query = db.from('logs')
        .select('session_date,day_key,status,merged:log_obj->merged,origins:log_obj->source_day_keys')
        .eq('user_id',userId).eq('plan_id',planId).gte('session_date',start).lt('session_date',before)
        .not('closed_at','is',null).not('log_obj->sets->0','is',null)
        .or('log_obj->>pending_close.is.null,log_obj->>pending_close.eq.false')
        .order('session_date',{ascending:false}).order('id').range(offset,offset+249);
      const {data,error} = await (run ? query.eq('log_obj->>run_id',run) : query.is('log_obj->>run_id',null));
      if (error) throw error;
      for (const row of data ?? []) visits.push({
        session_date:row.session_date,day_key:run ? row.day_key.split('@')[0]! : row.day_key,
        status:row.status,log_obj:{merged:row.merged===true,
          source_day_keys:Array.isArray(row.origins) ? row.origins.filter((k): k is string => typeof k === 'string') : undefined},
      });
      if (!data || data.length<250) return visits;
    }
  },

  async getLogs(
    userId: string,
    opts?: {
      offset?: number;
      dates?: string[];
      from?: string;
      date?: string;
      limit?: number;
      exerciseId?: string;
      previous?: { plan: string; day: string; run?: string; before: string };
      progressOnly?: boolean;
      homeSwaps?: boolean;
    },
  ): Promise<SessionLog[]> {
    const db = getSupabase();
    // Las gráficas no necesitan copias de memoria, recetas ni recibos por sesión.
    const fields = 'id,user_id,plan_id,session_date,week_num,day_key,status,closed_at,';
    const detail = ('sets,run_id,deload,pending_close,retroactive,merged,source_day_keys,confirmed' + (opts?.homeSwaps ? ',swaps' : ''))
      .split(',').map(k=>k+':log_obj->'+k).join(',');
    let q = db
      .from('logs')
      .select(fields + (opts?.progressOnly ? detail : 'log_obj'))
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .order('id');
    if (opts?.offset !== undefined) q = q.range(opts.offset, opts.offset + 249);
    if (opts?.previous) {
      const {plan,day,run,before} = opts.previous;
      q = q.eq('plan_id',plan).eq('day_key',storageKey(day,run)).lt('session_date',before)
        .not('closed_at','is',null).not('log_obj->sets','eq','[]')
        .or('log_obj->>pending_close.is.null,log_obj->>pending_close.eq.false');
    }
    if (opts?.dates) q = q.in('session_date', opts.dates);
    if (opts?.date) q = q.eq('session_date', opts.date);
    if (opts?.from) q = q.gte('session_date', opts.from);
    if (opts?.exerciseId) q = q.contains('log_obj', { sets: [{ ex_id: opts.exerciseId }] });
    if (opts?.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw error;
    const rows = opts?.progressOnly ? (data ?? []).map(row => {
      const {id,user_id,plan_id,session_date,week_num,day_key,status,closed_at,...log_obj} =
        row as unknown as Record<string,unknown>;
      return {id,user_id,plan_id,session_date,week_num,day_key,status,closed_at,log_obj};
    }) : data;
    return ((rows ?? []) as unknown as SessionLog[]).map((log) => ({
      ...log,
      day_key: log.log_obj.run_id ? log.day_key.split('@')[0]! : log.day_key,
    }));
  },

  // Los cálculos pertenecen al motor. La RPC guarda turno, memoria y ajustes como una unidad.
  async commitClose(input: {
    log: Omit<SessionLog, 'id'> & { id?: string };
    revision?: string;
    changes:
      | (Pick<UserState, 'receipts' | 'recentTraining' | 'e1rm_map'> &
          Partial<Pick<UserState, 'deload_flag' | 'deload_until' | 'plan_pauses'>>)
      | null;
    overrideVersion?: string;
    overrides?: Pick<UserPlanOverrides, 'goal' | 'overrides_obj'>;
  }): Promise<'applied' | 'history' | 'replay'> {
    const { log } = input;
    const { data, error } = await getSupabase().rpc('gym_close_v2', {
      p_log: { ...log, day_key: storageKey(log.day_key, log.log_obj.run_id) },
      p_revision: input.revision ?? null,
      p_changes: input.changes,
      p_override_version: input.overrideVersion ?? null,
      p_overrides: input.overrides ?? null,
    });
    if (error?.code === '23505' || error?.code === '40001' || data === 'conflict') conflict();
    if (error) throw error;
    if (data !== 'applied' && data !== 'history' && data !== 'replay') {
      throw new AppError('unknown_close', 'No se pudo confirmar el cierre. Reintenta.', 503);
    }
    return data;
  },

  async upsertLog(log: Omit<SessionLog, 'id'> & { id?: string }): Promise<SessionLog> {
    const db = getSupabase();
    // Escritura condicional atómica. Las filas anteriores a la actualización no tienen revisión.
    const previous = log.log_obj.revision;
    const payload = {
      ...log,
      day_key: storageKey(log.day_key, log.log_obj.run_id),
      log_obj: { ...log.log_obj, sync_rev: (log.log_obj.sync_rev ?? 0) + 1, revision: crypto.randomUUID() },
    };
    const update = db
      .from('logs')
      .update(payload)
      .eq('user_id', log.user_id)
      .eq('id', log.id ?? '');
    const query = log.id
      ? previous
        ? update.eq('log_obj->>revision', previous)
        : update.is('log_obj->>revision', null)
      : db.from('logs').insert(payload);
    const { data, error } = await query.select().maybeSingle();
    if (error?.code === '23505' && error.message === 'fit_conflict')
      throw new AppError('fit_conflict', 'La actividad ya pertenece a otro turno.', 409);
    if (error?.code === '23505') conflict();
    if (error) throw error;
    if (!data) conflict();
    return { ...data, day_key: log.day_key } as SessionLog;
  },

  async getExercises(ids?: readonly string[]): Promise<Map<string, Exercise>> {
    const now = Date.now();
    if (!exCache || now - exCache.at > EXERCISE_TTL_MS) {
      const db = getSupabase();
      const { data, error } = await db
        .from('exercises')
        .select('id,name,step_kg,is_compound,base_ratio,meta_obj');
      if (error) throw error;

      const map = new Map<string, Exercise>();
      const rows = (data ?? []) as Exercise[];
      const source = [...EXERCISE_CATALOG, ...rows];
      for (const ex of source) {
        map.set(ex.id, {
          ...ex,
          step_kg: Number(ex.step_kg),
          base_ratio: Number(ex.base_ratio),
        });
      }
      exCache = { at: now, map };
    }

    if (!ids) return exCache.map;
    const sub = new Map<string, Exercise>();
    for (const id of ids) {
      const found = exCache.map.get(id);
      if (found) sub.set(id, found);
    }
    return sub;
  },

  invalidateExerciseCache(): void {
    exCache = null;
  },

  async getPlanOverrides(userId: string, planId: string): Promise<UserPlanOverrides | null> {
    const db = getSupabase();
    const { data, error } = await db
      .from('user_plan_overrides')
      .select('user_id,plan_id,goal,overrides_obj,updated_at')
      .eq('user_id', userId)
      .eq('plan_id', planId)
      .maybeSingle();

    if (error) {
      // Si la tabla user_plan_overrides aún no se ha creado en Supabase, lee respaldo transparente en state_obj
      if (error.code === '42P01' || error.code === 'PGRST205' || /user_plan_overrides/i.test(error.message)) {
        const user = await this.getPublic(userId);
        const fb = user?.state_obj.plan_overrides_fallback?.[planId];
        if (!fb) return null;
        return {
          user_id: userId,
          plan_id: planId,
          goal: fb.goal,
          overrides_obj: fb.overrides_obj,
        };
      }
      throw error;
    }

    if (!data) return null;
    return {
      user_id: String(data.user_id),
      plan_id: String(data.plan_id),
      goal: (data.goal as PlanGoal) ?? 'muscle',
      overrides_obj: (data.overrides_obj as Record<string, PlanOverrideEntry>) ?? {},
      updated_at: data.updated_at ? String(data.updated_at) : undefined,
    };
  },

  async savePlanOverrides(row: UserPlanOverrides): Promise<void> {
    const db = getSupabase();
    const { error } = await db.from('user_plan_overrides').upsert(
      {
        user_id: row.user_id,
        plan_id: row.plan_id,
        goal: row.goal,
        overrides_obj: row.overrides_obj,
      },
      { onConflict: 'user_id,plan_id' },
    );

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205' || /user_plan_overrides/i.test(error.message)) {
        const user = await this.getPublic(row.user_id);
        if (!user) return;
        await this.saveState(row.user_id, {
          ...user.state_obj,
          active_goal: row.goal,
          plan_overrides_fallback: {
            ...(user.state_obj.plan_overrides_fallback ?? {}),
            [row.plan_id]: { goal: row.goal, overrides_obj: row.overrides_obj },
          },
        });
        return;
      }
      throw error;
    }
  },
};
