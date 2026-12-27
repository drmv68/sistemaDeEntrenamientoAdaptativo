import { expect, it } from 'vitest';
import * as female from './femaleMap';
import * as male from './maleMap';
import { bodyShape, shapePath } from '@/engines/bodyShape';
import { MUSCLE_VIEW } from '@/config/muscles';
for (const sex of ['M', 'F'] as const) {
  const { front, back, outline, contours } = sex === 'M' ? male : female;
  it(sex + ' mantiene todas las zonas seleccionables en la vista correcta', () => {
    const ids = [...front, ...back].map((r) => r.id);
    expect([...ids].sort()).toEqual(Object.keys(MUSCLE_VIEW).sort());
    for (const item of front) expect(MUSCLE_VIEW[item.id]).toBe('front');
    for (const item of back) expect(MUSCLE_VIEW[item.id]).toBe('back');
  });
  it(
    sex + ' mantiene el contorno y las regiones dentro del lienzo con medidas extremas o incompletas',
    () => {
      for (const kg of [25, 65, 95, 300, NaN])
        for (const cm of [120, 175, 230, null, 0]) {
          const shape = bodyShape(sex, kg, cm);
          for (const path of [
            outline,
            contours.front,
            contours.back,
            ...front.map((r) => r.d),
            ...back.map((r) => r.d),
          ]) {
            const d = shapePath(path, shape);
            expect(d).not.toMatch(/NaN|Infinity/);
            expect(
              [...d.matchAll(/([\d.]+) ([\d.]+)/g)].every(
                ([, x, y]) =>
                  Number(x) > 0 && Number(x) < 200 && Math.abs((Number(y) - 137) * shape.height) <= 146,
              ),
            ).toBe(true);
          }
        }
    },
  );
}
