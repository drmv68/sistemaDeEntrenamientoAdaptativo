import { expect, it } from 'vitest';
import { deckMode, openCard, revealCount } from '../deck';
it('abre desde la primera y recoge en sentido inverso por tramos de 95 px', () => {
  expect([-50, 0, 94, 95, 189, 190, 400, 95, 0].map((y) => revealCount(y, 3))).toEqual([
    0, 0, 0, 1, 1, 2, 3, 1, 0,
  ]);
  expect(revealCount(320, 0)).toBe(0);
});
it('la selección manual abre una ficha y los modos fijos ignoran el desplazamiento', () => {
  const ids = [0, 1, 2];
  expect(ids.map((i) => openCard('stack', i, 3, i === 1))).toEqual([false, true, false]);
  expect(ids.map((i) => openCard('list', i, 0, false))).toEqual([true, true, true]);
  expect(ids.map((i) => openCard('auto', i, 1, i === 2))).toEqual([true, false, true]);
  expect([null, 'otra', 'stack', 'list'].map(deckMode)).toEqual(['auto', 'auto', 'stack', 'list']);
});
