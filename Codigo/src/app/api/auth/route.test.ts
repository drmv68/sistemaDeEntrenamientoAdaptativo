import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from './route';
import { reserveLogin } from '@/lib/loginLimit';

vi.mock('server-only', () => ({}));
const findLogin = vi.hoisted(() => vi.fn());
vi.mock('@/services/userRepo', () => ({ userRepo: { findLogin } }));
vi.mock('@/lib/auth', () => ({
  verifyPassword: async (plain: string) => plain === 'vieja',
  signSession: async () => 'test',
  setSessionCookie: vi.fn(),
}));

function request(ip: string, name = 'Sofía Díaz', password = 'error') {
  return new Request('https://example.org/api/auth', {
    method: 'POST',
    headers: { 'x-vercel-forwarded-for': ip },
    body: JSON.stringify({ name, password }),
  });
}
beforeEach(() => {
  vi.stubEnv('VERCEL', '1');
  findLogin.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('reserva en paralelo, normaliza nombres y responde con espera antes de consultar la base', async () => {
  vi.useFakeTimers();
  const ip = '192.0.2.1';
  const batch = Promise.all(Array.from({ length: 5 }, () => POST(request(ip))));
  await vi.advanceTimersByTimeAsync(5);
  const denied = await POST(request(ip, 'sofia   DIAZ'));
  expect(denied.status).toBe(429);
  expect(denied.headers.get('Retry-After')).toBe('60');
  expect(findLogin).toHaveBeenCalledTimes(5);
  expect(reserveLogin(request('192.0.2.2'), 'Sofía Díaz').retrySeconds).toBeUndefined();
  expect(reserveLogin(request(ip), 'Otra cuenta').retrySeconds).toBeUndefined();
  await vi.advanceTimersByTimeAsync(60_000);
  expect((await batch).every(r => r.status === 401)).toBe(true);
  expect(reserveLogin(request(ip), 'Sofía Díaz').retrySeconds).toBeUndefined();
});

it('limita también el total por dirección al cambiar de nombre', () => {
  const req = request('192.0.2.3');
  for (let i = 0; i < 20; i++) expect(reserveLogin(req, String(i)).retrySeconds).toBeUndefined();
  expect(reserveLogin(req, 'otra').retrySeconds).toBeGreaterThan(0);
});

it('ni un fallo del servicio ni una clave antigua correcta gastan intentos fallidos', async () => {
  const ip = '192.0.2.4';
  findLogin.mockRejectedValueOnce(new Error('offline'));
  expect((await POST(request(ip))).status).toBe(500);
  findLogin.mockResolvedValue([{ id: 'demo', name: 'Sofía Díaz', sex: 'F', pass_hash: 'test' }]);
  for (let i = 0; i < 6; i++) expect((await POST(request(ip, 'Sofía Díaz', 'vieja'))).status).toBe(200);
  for (let i = 0; i < 5; i++) expect(reserveLogin(request(ip), 'Sofía Díaz').retrySeconds).toBeUndefined();
});
