import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { digest } from '@/lib/watchAuth';
import { requireUserId, AppError, ok, withErrors } from '@/lib/http';
import { getSupabase } from '@/lib/supabase';

const headers = { 'Cache-Control': 'private, no-store' };
const fields = 'id,watch_type,last_used_at,created_at';
async function owner(req: Request) {
  const id = await requireUserId(req);
  if (req.headers.get('x-gym-account') !== encodeURIComponent(id))
    throw new AppError('account', 'Abre tu cuenta.', 403);
  return id;
}
export const GET = withErrors(async (req: Request) => {
  const user = await owner(req);
  const { data, error } = await getSupabase()
    .from('user_watch_tokens')
    .select(fields)
    .eq('user_id', user)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ok(data, 200, headers);
});
export const POST = withErrors(async (req: Request) => {
  const user = await owner(req);
  const { type } = z
    .object({ type: z.enum(['apple_watch', 'other']) })
    .strict()
    .parse(await req.json().catch(() => null));
  const active = await getSupabase().from('user_watch_tokens')
    .select('id', { count: 'exact', head: true }).eq('user_id', user).is('revoked_at', null);
  if (active.error) throw active.error;
  if ((active.count ?? 0) >= 5)
    throw new AppError('limit', 'Ya tienes cinco relojes. Desvincula uno para continuar.', 409);
  const token = 'gym_' + randomBytes(32).toString('base64url');
  const { data, error } = await getSupabase()
    .from('user_watch_tokens')
    .insert({ user_id: user, watch_type: type, token_hash: digest(token) })
    .select(fields)
    .single();
  if (error?.message === 'watch_limit')
    throw new AppError('limit', 'Ya tienes cinco relojes. Desvincula uno para continuar.', 409);
  if (error) throw error;
  return ok({ token, device: data }, 201, headers);
});
export const DELETE = withErrors(async (req: Request) => {
  const user = await owner(req);
  const { id } = z
    .object({ id: z.uuid() })
    .strict()
    .parse(await req.json().catch(() => null));
  const { error } = await getSupabase()
    .from('user_watch_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user)
    .eq('id', id)
    .is('revoked_at', null);
  if (error) throw error;
  return ok({ revoked: true }, 200, headers);
});
