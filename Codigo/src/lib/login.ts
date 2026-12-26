import 'server-only';
import { verifyPassword } from './auth';
import type { UserRow } from '@/types/contracts';

type Candidate = Pick<UserRow, 'id' | 'name' | 'sex' | 'pass_hash'>;
export const MAX_MATCHES = 6;
export const normalizeLogin = (s: string) =>
  s.trim().replace(/\s+/gu, ' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

// El patrón solo contiene caracteres generados o literales permitidos, nunca una expresión del usuario.
export function namePattern(text: string) {
  const name = normalizeLogin(text);
  if (!name || !/^[\p{L} '-]+$/u.test(name)) return null;
  const letters: Record<string, string> = {
    a: '[aáàäâã]',
    e: '[eéèëê]',
    i: '[iíìïî]',
    o: '[oóòöôõ]',
    u: '[uúùüû]',
    n: '[nñ]',
    c: '[cç]',
    ' ': '[[:space:]]+',
  };
  return (
    '^[[:space:]]*' +
    Array.from(name, (c) => (c === ' ' ? letters[c] : (letters[c] ?? c) + '[\u0300-\u036f]*')).join('') +
    (name.includes(' ') ? '[[:space:]]*$' : '([[:space:]]|$)')
  );
}
export async function matchLogin(input: string, password: string, rows: Candidate[]) {
  if (!rows.length || rows.length > MAX_MATCHES) return null;
  const name = normalizeLogin(input);
  const matched: Candidate[] = [];
  for (const r of rows) {
    const full = normalizeLogin(r.name);
    if (
      (r.id === input || full === name || full.split(' ')[0] === name) &&
      (await verifyPassword(password, r.pass_hash))
    )
      matched.push(r);
  }
  // Un mismo nombre y clave en varias cuentas requiere el ID.
  return matched.length === 1 ? matched[0]! : null;
}
