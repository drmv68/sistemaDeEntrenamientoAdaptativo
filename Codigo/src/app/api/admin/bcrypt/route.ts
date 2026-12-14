import { genSalt } from 'bcryptjs';
import { canPublish } from '@/lib/access';
import { fail, ok, requireUserId, withErrors } from '@/lib/http';

export const runtime = 'nodejs';
// Solo se solicita una sal. La contraseña y el resultado permanecen en el dispositivo.
export const POST = withErrors(async (req: Request) => {
  const id = await requireUserId(req);
  if (!canPublish(id)) return fail('forbidden', 'Solo para administración.', 403);
  return ok({ salt: await genSalt(12) }, 200, { 'Cache-Control': 'no-store' });
});
