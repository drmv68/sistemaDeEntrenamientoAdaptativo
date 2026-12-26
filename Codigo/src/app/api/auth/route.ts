import { reserveLogin } from '@/lib/loginLimit';
import { matchLogin } from '@/lib/login';
import { z } from 'zod';
import { COPY } from '@/config/copy';
import { clearSessionCookie, setSessionCookie, signSession } from '@/lib/auth';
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
  const attempt = reserveLogin(req, body.name);
  if (attempt.retrySeconds !== undefined) {
    const seconds = attempt.retrySeconds;
    const response = fail('too_many_attempts', `Demasiados intentos. Vuelve a probar en ${seconds} s.`, 429);
    response.headers.set('Retry-After', String(seconds));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }

  let matchedUser;
  try {
    matchedUser = await matchLogin(body.name, body.password, await userRepo.findLogin(body.name));
  } catch (error) {
    attempt.release();
    throw error;
  }
  if (!matchedUser) {
    await delay(400);
    return fail('bad_credentials', COPY.login.error, 401);
  }

  attempt.release();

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
