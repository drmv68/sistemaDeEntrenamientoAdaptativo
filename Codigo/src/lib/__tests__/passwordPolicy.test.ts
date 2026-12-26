import { spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { expect, it } from 'vitest';
import { newPasswordError } from '@/lib/passwordPolicy';

it('acepta desde seis caracteres y rechaza solo espacios', () => {
  expect(newPasswordError('clave')).toContain('6');
  expect(newPasswordError('      ')).not.toBeNull();
  expect(newPasswordError('clave6')).toBeNull();
  expect(newPasswordError('🙂'.repeat(5))).not.toBeNull();
  expect(newPasswordError('🙂'.repeat(6))).toBeNull();
});

it('respeta el límite de bytes de bcrypt sin truncar caracteres', () => {
  expect(newPasswordError('ñ'.repeat(36))).toBeNull();
  expect(newPasswordError('ñ'.repeat(36) + '1')).toContain('72 bytes');
});

it('la consola genera bcrypt de coste 12 con seis caracteres y rechaza cinco sin emitir hash', () => {
  const run = (input: string) => spawnSync(process.execPath, ['scripts/hash.mjs'], { input, encoding: 'utf8' });
  const invalid = run('corto\n');
  expect(invalid.status).toBe(1);
  expect(invalid.stdout).toBe('');
  const valid = run('prueba\r\n');
  expect(valid.status).toBe(0);
  expect(bcrypt.getRounds(valid.stdout.trim())).toBe(12);
  expect(bcrypt.compareSync('prueba', valid.stdout.trim())).toBe(true);
}, 15000);
