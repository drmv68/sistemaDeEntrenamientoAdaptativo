import { expect, it } from 'vitest';
import { bodyShape, shapePath } from '../bodyShape';
it('usa las referencias solo para dibujar y mantiene la escala dentro del lienzo', () => {
  for (const sex of ['F', 'M'] as const) {
    const base = bodyShape(sex, 65, null);
    expect(base).toEqual(bodyShape(sex, 65, sex === 'M' ? 175 : 162));
    expect(bodyShape(sex, 65, 230).height).toBe(1.07);
    expect(bodyShape(sex, 65, 120).height).toBe(0.93);
    const [left, right] = shapePath('M60 70 L140 70', base)
      .match(/\d+\.\d+/g)!
      .map(Number);
    expect(left! + right!).toBeCloseTo(200);
    expect(bodyShape(sex, 85, null).waist).toBeGreaterThan(base.waist);
  }
});

it('ensancha la misma zona del dibujo según el IMC sin cambiar la referencia muscular', () => {
  for (const sex of ['F', 'M'] as const) {
    const a = bodyShape(sex, 78, 190);
    const b = bodyShape(sex, 78, 160);
    expect(a.waist).toBeLessThan(b.waist);
    expect(a.hips).toBeLessThan(b.hips);
    expect(bodyShape(sex, 100, 200).waist).toBeCloseTo(bodyShape(sex, 64, 160).waist);
  }
});

it('suaviza el relieve masculino y da más amplitud a la cintura sin alterar pies ni cabeza', () => {
  const medium = bodyShape('M', 92, 200);
  const wide = bodyShape('M', 140, 200);
  expect(wide.detail).toBeLessThan(medium.detail);
  expect(wide.waist).toBeGreaterThan(wide.hips);
  expect(wide.thigh).toBeGreaterThan(wide.calf);
  expect(wide.calf).toBeGreaterThan(medium.calf);
  expect(shapePath('M87 24 L80 267', wide)).toEqual(shapePath('M87 24 L80 267', medium));
});
it('mantiene independientes los dos perfiles para el mismo peso y altura', () => {
  const f = bodyShape('F', 100, 175);
  const m = bodyShape('M', 100, 175);
  expect(f.detail).toBe(0.2);
  expect(m.detail).toBeLessThan(f.detail);
  expect(m.waist).toBeGreaterThan(f.waist);
});
it('ajusta muslos y pantorrillas por separado con extremos acotados', () => {
  const small = bodyShape('F', 48, 165);
  const large = bodyShape('F', 88, 165);
  expect(small.thigh).toBeLessThan(large.thigh!);
  expect(large.calf).toBeLessThan(large.thigh!);
  expect(bodyShape('F', 300, 165).thigh).toBeCloseTo(1.155);
  const [left, right] = shapePath('M73 172 L127 172', large)
    .match(/\d+\.\d+/g)!
    .map(Number);
  expect(left! + right!).toBeCloseTo(200);
  expect(right! - left!).toBeCloseTo(54 * (1 + 0.155 * ((88 / 1.65 ** 2 - 23) / 12)), 1);
});
