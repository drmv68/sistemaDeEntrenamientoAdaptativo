import 'server-only';
import { isIP } from 'node:net';
import { normalizeLogin } from './login';

const WINDOW_MS = 60_000;
const MAX_ADDRESSES = 2048;
const PER_NAME = 5;
const PER_ADDRESS = 20;

type Window = { until: number; total: number; names: Map<string, number> };

// Protección local por instancia. Los contadores solo viven en memoria.
const windows = new Map<string, Window>();

export function reserveLogin(req: Request, input: string) {
  // Fuera de Vercel no confiamos en cabeceras enviadas por el cliente.
  const ip = process.env.VERCEL === '1' ? req.headers.get('x-vercel-forwarded-for')?.trim() : null;
  const address = ip && isIP(ip) ? ip : 'local';
  const now = Date.now();
  // Ventanas de duración fija, en orden de apertura. Sin tareas periódicas.
  for (const [key, entry] of windows) {
    if (entry.until > now) break;
    windows.delete(key);
  }
  let current = windows.get(address);
  if (!current) {
    if (windows.size >= MAX_ADDRESSES) windows.delete(windows.keys().next().value!);
    current = { until: now + WINDOW_MS, total: 0, names: new Map() };
    windows.set(address, current);
  }
  const name = normalizeLogin(input);
  const count = current.names.get(name) ?? 0;
  if (count >= PER_NAME || current.total >= PER_ADDRESS) {
    return { retrySeconds: Math.ceil((current.until - now) / 1000) };
  }
  // Reservar antes de consultar Supabase evita que entren solicitudes simultáneas sin contabilizar.
  current.total++;
  current.names.set(name, count + 1);
  return {
    release() {
      current.total--;
      const remaining = current.names.get(name)! - 1;
      if (remaining) current.names.set(name, remaining);
      else current.names.delete(name);
    },
  };
}
