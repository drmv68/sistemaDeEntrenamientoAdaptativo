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
