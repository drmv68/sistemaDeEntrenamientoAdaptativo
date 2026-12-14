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
  name: z.string().trim().min(1, 'Ingresa tu nombre').max(80),
  password: z.string().min(1, 'Ingresa tu contraseña').max(128),
});

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const POST = withErrors(async (req: Request) => {
  const body = LoginSchema.parse(await req.json());
  const candidates = await userRepo.findUsersByName(body.name);

  if (candidates.length === 0) {
    await delay(400);
    return fail('bad_credentials', COPY.login.error, 401);
  }

  let matchedUser: (typeof candidates)[number] | null = null;
  let needsUpgrade = false;

  for (const candidate of candidates) {
    const check = await verifyPassword(body.password, candidate.pass_hash);
    if (check.ok) {
      matchedUser = candidate;
      needsUpgrade = check.upgrade;
      break;
    }
  }

  if (!matchedUser) {
    await delay(400);
    return fail('bad_credentials', COPY.login.error, 401);
  }

  if (needsUpgrade) {
    const newHash = await hashPassword(body.password);
    await userRepo.upgradeHash(matchedUser.id, newHash);
  }

  // Internamente toda la sesión y búsquedas usan siempre user.id
  const token = await signSession({
    sub: matchedUser.id,
    name: matchedUser.name,
    sex: matchedUser.sex,
  });
  const res = ok({ name: matchedUser.name, sex: matchedUser.sex });
  setSessionCookie(res, token);
  return res;
});

export async function DELETE() {
  const res = ok({ logged_out: true });
  clearSessionCookie(res);
  return res;
}
