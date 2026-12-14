import 'server-only';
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
  type SessionLog,
  type UserPublic,
  type UserRow,
  type UserState,
} from '@/types/contracts';

const EXERCISE_TTL_MS = 5 * 60_000;
let exCache: { at: number; map: Map<string, Exercise> } | null = null;

function mergeState(raw: Partial<UserState> | null | undefined): UserState {
  return { ...emptyUserState(), ...(raw ?? {}) };
}

function normName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function toUserRow(row: Record<string, unknown>): UserPublic {
  return {
    ...(row as unknown as UserPublic),
    weight_kg: Number(row.weight_kg),
    height_cm: row.height_cm !== null ? Number(row.height_cm) : null,
    state_obj: mergeState(row.state_obj as Partial<UserState>),
  };
}

export const userRepo = {
  async findLogin(input: string): Promise<Pick<UserRow, 'id' | 'name' | 'sex' | 'pass_hash'> | null> {
    const db = getSupabase();
    const columns = 'id,name,sex,pass_hash';
    const direct = await db.from('users').select(columns).eq('id', input).maybeSingle();
    if (direct.error) throw direct.error;
    if (direct.data) return direct.data;
    // Compatibilidad con nombres únicos. Nunca leer el estado deportivo al iniciar sesión.
    if (/[%_*\\]/.test(input)) return null;
    const matches = await db
      .from('users')
      .select(columns)
      .ilike('name', input + '%')
      .limit(20);
    if (matches.error) throw matches.error;
    const target = normName(input);
    const rows = matches.data ?? [];
    const exact = rows.filter((row) => normName(row.name) === target);
    const candidates = exact.length
      ? exact
      : rows.filter((row) => normName(row.name).split(' ')[0] === target);
    return candidates.length === 1 && rows.length < 20 ? candidates[0]! : null;
  },

  async getPublic(id: string): Promise<UserPublic | null> {
    const { data, error } = await getSupabase()
      .from('users')
      .select('id,name,sex,weight_kg,height_cm,level,state_obj')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? toUserRow(data) : null;
  },

  async saveState(id: string, state: UserState): Promise<void> {
    const db = getSupabase();
    const query = db
      .from('users')
      .update({ state_obj: { ...state, revision: crypto.randomUUID() } })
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

  async getLogs(
    userId: string,
    opts?: { offset?: number; from?: string; date?: string; limit?: number },
  ): Promise<SessionLog[]> {
    const db = getSupabase();
    let q = db
      .from('logs')
      .select('id,user_id,plan_id,session_date,week_num,day_key,status,log_obj,closed_at')
      .eq('user_id', userId)
      .order('session_date', { ascending: false })
      .order('id');
    if (opts?.offset !== undefined) q = q.range(opts.offset, opts.offset + 249);
    if (opts?.date) q = q.eq('session_date', opts.date);
    if (opts?.from) q = q.gte('session_date', opts.from);
    if (opts?.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? []) as SessionLog[]).map((log) => ({
      ...log,
      day_key: log.log_obj.run_id ? log.day_key.split('@')[0]! : log.day_key,
    }));
  },

  async upsertLog(log: Omit<SessionLog, 'id'> & { id?: string }): Promise<SessionLog> {
    const db = getSupabase();
    // Escritura condicional atómica. Las filas anteriores a la actualización no tienen revisión.
    const previous = log.log_obj.revision;
    const payload = {
      ...log,
      day_key: storageKey(log.day_key, log.log_obj.run_id),
      log_obj: { ...log.log_obj, revision: crypto.randomUUID() },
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
      const source = rows.length > 0 ? rows : EXERCISE_CATALOG;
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
};
