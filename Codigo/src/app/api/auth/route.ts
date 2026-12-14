import { z } from 'zod';
import { COPY } from '@/config/copy';
import {
  clearSessionCookie,
  hashPassword,
  setSessionCookie,
  signSession,
  verifyPassword,
} from '@/lib/auth';
import { fail, ok, withErrors } from '@/lib/http';
import { userRepo } from '@/services/userRepo';

export const runtime = 'nodejs';

const LoginSchema = z.object({
  id: z.string().trim().min(1, 'Ingresa tu ID').max(64),
  password: z.string().min(1, 'Ingresa tu contraseña').max(128),
});

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const POST = withErrors(async (req: Request) => {
  const body = LoginSchema.parse(await req.json());
  const user = await userRepo.getUser(body.id);

  if (!user) {
    await delay(400);
    return fail('bad_credentials', COPY.login.error, 401);
  }

  const check = await verifyPassword(body.password, user.pass_hash);
  if (!check.ok) {
    await delay(400);
    return fail('bad_credentials', COPY.login.error, 401);
  }

  if (check.upgrade) {
    const newHash = await hashPassword(body.password);
    await userRepo.upgradeHash(user.id, newHash);
  }

  const token = await signSession({ sub: user.id, name: user.name, sex: user.sex });
  const res = ok({ name: user.name, sex: user.sex });
  setSessionCookie(res, token);
  return res;
});

export async function DELETE() {
  const res = ok({ logged_out: true });
  clearSessionCookie(res);
  return res;
}
