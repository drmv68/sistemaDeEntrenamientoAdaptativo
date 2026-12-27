import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { GymZoneDetail } from './GymZoneDetail';
import type { MuscleVolume } from '@/types/contracts';
const row: MuscleVolume = {
  muscle: 'triceps',
  fractional: 1.5,
  heat: 0.15,
  direct: 0,
  indirect: 3,
  target_min: 8,
  target_max: 12,
  alert: 'low',
};
const render = (zone: MuscleVolume) =>
  renderToStaticMarkup(createElement(GymZoneDetail, { zone, light: false }));
it('el desglose y el cálculo están plegados y no se comparan tipos de estímulo', () => {
  const html = render({ ...row, sources: [{ id: 'press', name: 'Press', sets: 3, reps: 27, kg: 42.5 }] });
  expect(html).toMatch(/<details>.*Ver actividad.*Press.*42,5 kg.*<details.*Cómo se cuentan/);
  expect(html).not.toMatch(/<details open|indirectas|directas/i);
});
it('sin registros no ofrece un desplegable vacío', () => expect(render(row)).not.toContain('<details'));
it('solo explica el rango dentro del detalle y distingue el exceso del objetivo cumplido', () => {
  const html = render({
    ...row,
    fractional: 13,
    lastWorked: '2026-12-24',
    previousVolume: 10,
    sources: [{ id: 'press', name: 'Press', sets: 13, reps: 90, kg: 50 }],
  });
  expect(html).toMatch(/<details>.*superaste.*Última actividad.*24.*semana pasada · 10 series/);
});
