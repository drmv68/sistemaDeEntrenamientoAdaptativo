import { expect, it } from 'vitest';
import { scheduledTone, accountTone } from '../../lib/tone';
it('prefiere la elección personal sobre los valores iniciales', () => {
  expect(accountTone(null, 'F')).toBe('light');
  expect(accountTone('invalid', 'M')).toBe('dark');
  expect(accountTone('auto', 'M')).toBe('auto');
  expect(accountTone('dark', 'F')).toBe('dark');
});
it('cambia a las 06:01 y 18:00 de Bogotá sin sondeos', () => {
  const at = (time: string) => scheduledTone(new Date('2026-12-27T' + time + '-05:00'));
  expect(at('06:00:59.500')).toEqual({ light: false, delay: 500 });
  expect(at('06:01:00')).toEqual({ light: true, delay: 719 * 60000 });
  expect(at('17:59:59')).toEqual({ light: true, delay: 1000 });
  expect(at('18:00:00')).toEqual({ light: false, delay: 721 * 60000 });
});
it('sigue la zona elegida y vuelve a Bogotá si es inválida', () => {
  const time = new Date('2026-12-27T08:00Z');
  expect(scheduledTone(time, 'UTC').light).toBe(true);
  expect(scheduledTone(time, 'invalid').light).toBe(false);
});
