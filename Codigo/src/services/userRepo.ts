import 'server-only';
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

function toUserRow(row: Record<string, unknown>): UserRow {
  return {
    ...(row as unknown as UserRow),
    weight_kg: Number(row.weight_kg),
    height_cm: row.height_cm !== null ? Number(row.height_cm) : null,
    state_obj: mergeState(row.state_obj as Partial<UserState>),
  };
}

export const userRepo = {
  async getUser(id: string): Promise<UserRow | null> {
    const db = getSupabase();
    const { data, error } = await db
      .from('users')
      .select('id,name,sex,pass_hash,weight_kg,height_cm,level,state_obj')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return toUserRow(data as Record<string, unknown>);
  },

  async findUsersByName(inputName: string): Promise<UserRow[]> {
    const target = normName(inputName);
    if (!target) return [];
    const db = getSupabase();
    const { data, error } = await db
      .from('users')
      .select('id,name,sex,pass_hash,weight_kg,height_cm,level,state_obj');
    if (error) throw error;
    const all = ((data ?? []) as Record<string, unknown>[]).map(toUserRow);

    const exact = all.filter((u) => normName(u.name) === target);
    if (exact.length > 0) return exact;

    // Permite entrar con solo el primer nombre (ej. "daniel" para "Daniel Mosquera")
    return all.filter((u) => normName(u.name).split(' ')[0] === target);
  },

  async getPublic(id: string): Promise<UserPublic | null> {
    const row = await this.getUser(id);
    if (!row) return null;
    const { pass_hash: _, ...pub } = row;
    void _;
    return pub;
  },

  async saveState(id: string, state: UserState): Promise<void> {
    const db = getSupabase();
    const { error } = await db.from('users').update({ state_obj: state }).eq('id', id);
    if (error) throw error;
  },

  async upgradeHash(id: string, passHash: string): Promise<void> {
    const db = getSupabase();
    const { error } = await db.from('users').update({ pass_hash: passHash }).eq('id', id);
    if (error) throw error;
  },

  async getLogs(
    userId: string,
    opts?: { from?: string; limit?: number },
  ): Promise<SessionLog[]> {
    const db = getSupabase();
    let q = db
      .from('logs')
      .select('id,user_id,plan_id,session_date,week_num,day_key,status,log_obj,closed_at')
      .eq('user_id', userId)
      .order('session_date', { ascending: false });
    if (opts?.from) q = q.gte('session_date', opts.from);
    if (opts?.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as SessionLog[];
  },

  async upsertLog(log: Omit<SessionLog, 'id'> & { id?: string }): Promise<SessionLog> {
    const db = getSupabase();
    const { data, error } = await db
      .from('logs')
      .upsert(log, { onConflict: 'user_id,session_date,day_key' })
      .select('id,user_id,plan_id,session_date,week_num,day_key,status,log_obj,closed_at')
      .single();
    if (error) throw error;
    return data as SessionLog;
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
