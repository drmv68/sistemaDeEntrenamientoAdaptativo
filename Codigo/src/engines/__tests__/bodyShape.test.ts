import { expect, it } from 'vitest';
import { bodyShape, shapePath } from '../bodyShape';
it('usa las referencias solo para dibujar y mantiene la escala dentro del lienzo', () => {
  for (const sex of ['F', 'M'] as const) {
    const base = bodyShape(sex, 65, null, [], []);
    expect(base).toEqual(bodyShape(sex, 65, sex === 'M' ? 175 : 162, [], []));
    expect(bodyShape(sex, 65, 230, [], []).height).toBe(1.07);
    expect(bodyShape(sex, 65, 120, [], []).height).toBe(0.93);
    const [left, right] = shapePath('M60 70 L140 70', base)
      .match(/\d+\.\d+/g)!
      .map(Number);
    expect(left! + right!).toBeCloseTo(200);
    expect(bodyShape(sex, 85, null, [], []).waist).toBeGreaterThan(base.waist);
  }
});

it('ensancha la misma zona del dibujo según el IMC sin cambiar la referencia muscular', () => {
  for (const sex of ['F', 'M'] as const) {
    const a = bodyShape(sex, 78, 190, [], []);
    const b = bodyShape(sex, 78, 160, [], []);
    expect(a.waist).toBeLessThan(b.waist);
    expect(a.hips).toBeLessThan(b.hips);
    expect(bodyShape(sex, 100, 200, [], []).waist).toBeCloseTo(bodyShape(sex, 64, 160, [], []).waist);
  }
});

it('restaura las proporciones masculinas de producción', () => {
  const m = bodyShape('M', 140, 175, [], []);
  expect(m.waist).toBeCloseTo(1.14);
  expect(m.hips).toBeCloseTo(1.09);
  expect(m.thigh).toBeUndefined();
});
it('ajusta muslos y pantorrillas por separado con extremos acotados', () => {
  const small = bodyShape('F', 48, 165, [], []);
  const large = bodyShape('F', 88, 165, [], []);
  expect(small.thigh).toBeLessThan(large.thigh!);
  expect(large.calf).toBeLessThan(large.thigh!);
  expect(bodyShape('F', 300, 165, [], []).thigh).toBeCloseTo(1.155);
  const [left, right] = shapePath('M73 172 L127 172', large)
    .match(/\d+\.\d+/g)!
    .map(Number);
  expect(left! + right!).toBeCloseTo(200);
  expect(right! - left!).toBeCloseTo(54 * (1 + 0.155 * ((88 / 1.65 ** 2 - 23) / 12)), 1);
});
