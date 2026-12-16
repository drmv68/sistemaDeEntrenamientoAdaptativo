import { expect, it } from 'vitest';
import { deckMode, openCard, nearTail } from '../deck';
it('espera al final de la pila y evita desplegar debajo del pliegue', () => {
  expect(nearTail(380, 780, 800, 500)).toBe(false);
  expect(nearTail(320, 740, 800, 500)).toBe(false);
  expect(nearTail(310, 730, 800, 500)).toBe(true);
  expect(nearTail(90, 1150, 800, 500)).toBe(true);
  expect(nearTail(500, 572, 800, 0)).toBe(true);
});
it('la selección manual abre una ficha y los modos fijos ignoran el desplazamiento', () => {
  const ids = [0, 1, 2];
  expect(ids.map((i) => openCard('stack', i, 3, i === 1))).toEqual([false, true, false]);
  expect(ids.map((i) => openCard('list', i, 0, false))).toEqual([true, true, true]);
  expect(ids.map((i) => openCard('auto', i, 1, i === 2))).toEqual([true, false, true]);
  expect([null, 'otra', 'stack', 'list'].map(deckMode)).toEqual(['auto', 'auto', 'stack', 'list']);
});
