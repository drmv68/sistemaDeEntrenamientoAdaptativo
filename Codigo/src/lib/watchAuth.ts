import 'server-only';
import { createHash } from 'node:crypto';
import { getSupabase } from './supabase';
import { AppError, withErrors } from './http';

export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export type Device = { id: string; user_id: string };

export function watchRoute(run: (device: Device, req: Request) => Promise<unknown>) {
  return withErrors(async (req: Request) => {
    const token = /^Bearer (gym_[A-Za-z0-9_-]{43})$/i.exec(req.headers.get('authorization') ?? '')?.[1];
    const rejected = new AppError('invalid_token', 'Vuelve a vincular el reloj.', 401);
    if (!token) throw rejected;
    // Una sola operación comprueba vigencia, identifica la cuenta y registra el uso.
    const { data, error } = await getSupabase()
      .from('user_watch_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('token_hash', digest(token))
      .is('revoked_at', null)
      .select('id,user_id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw rejected;
    return Response.json(await run(data, req), { headers: { 'Cache-Control': 'private, no-store' } });
  });
}

export async function watchBody(req: Request, limit: number) {
  if (Number(req.headers.get('content-length')) > limit) throw new AppError('size', 'Divide el envío.', 413);
  const text = await req.text();
  if (text.length > limit) throw new AppError('size', 'Divide el envío.', 413);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError('json', 'Revisa el formato JSON.');
  }
}
