import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { readSession } from '@/lib/auth';
import type { ApiResult } from '@/types/contracts';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export function ok<T>(data: T, status = 200, headers?: HeadersInit): NextResponse<ApiResult<T>> {
  return NextResponse.json({ ok: true, data }, { status, headers });
}

export function fail(
  code: string,
  message: string,
  status = 400,
): NextResponse<ApiResult<never>> {
  return NextResponse.json({ ok: false, error: { code, message } }, { status });
}

export async function requireUserId(req: Request): Promise<string> {
  const session = await readSession();
  if (!session?.sub) {
    throw new AppError('unauthorized', 'Inicia sesión para continuar.', 401);
  }
  const scope = req.headers.get('x-gym-account');
  if (scope && scope !== encodeURIComponent(session.sub)) {
    throw new AppError('account_changed', 'La cuenta cambió. Vuelve a abrir la aplicación.', 409);
  }
  return session.sub;
}

export function withErrors<T extends unknown[]>(
  handler: (...args: T) => Promise<Response>,
): (...args: T) => Promise<Response> {
  return async (...args: T) => {
    try {
      return await handler(...args);
    } catch (err) {
      if (err instanceof AppError) {
        return fail(err.code, err.message, err.status);
      }
      if (err instanceof ZodError) {
        return fail('validation_error', err.issues[0]?.message ?? 'Datos inválidos.', 400);
      }
      return fail('server_error', 'Algo falló en el servidor.', 500);
    }
  };
}
