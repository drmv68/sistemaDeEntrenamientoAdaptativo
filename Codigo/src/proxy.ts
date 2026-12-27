import { jwtVerify } from 'jose';
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_NAME } from '@/config/constants';

export const config = {
  matcher: ['/calibrar/:path*', '/reloj/:path*', '/hoy/:path*', '/progreso/:path*', '/planes/:path*', '/api/:path*'],
};

function getSecret(): Uint8Array | null {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) return null;
  return new TextEncoder().encode(s);
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Estas tres rutas autentican exclusivamente el token del reloj en el servidor.
  if (['/api/watch/next', '/api/watch/sync', '/api/watch/hr-batch'].includes(pathname))
    return NextResponse.next();
  if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  const secret = getSecret();

  if (token && secret) {
    try {
      const { payload } = await jwtVerify(token, secret);
      if (payload.sub) {
        return NextResponse.next();
      }
    } catch {
      // Token inválido o expirado -> redirigir o 401 abajo
    }
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { ok: false, error: { code: 'unauthorized', message: 'Sesión requerida.' } },
      { status: 401 },
    );
  }

  return NextResponse.redirect(new URL('/login', req.url));
}
