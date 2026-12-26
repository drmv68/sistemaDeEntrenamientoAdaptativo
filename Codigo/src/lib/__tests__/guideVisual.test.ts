import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { MovementSketch } from '@/ui/features/MovementSketch';
import { parseAndValidateExcel } from '../excelPlanParser';
import { guideSteps } from '../guideSteps';
import { guideVisual } from '../guideVisual';
vi.mock('server-only', () => ({}));

it('separa variantes de casa y máquinas, sin adivinar por músculo', () => {
  expect(guideVisual('vit_meson', true, 'incline push up').sketch).toBeTruthy();
  expect(guideVisual('vit_meson', false).sketch).toBeUndefined();
  expect(guideVisual('vit_flexion', true, 'push up').art?.url).toBe('/guias/push-up.svg');
  expect(guideVisual('remo_maquina', false, 'chest supported row').art?.url).toBe('/guias/machine-row.svg');
  expect(guideVisual('otra', false, 'seated lateral raise').photo).toBeNull();
  expect(guideVisual('otra', false, 'leg press').art).toBeNull();
});
for (const file of readdirSync('data/plans').filter((f) => f.endsWith('.xlsx'))) {
  it('cada ejercicio programado y variante del archivo tiene una referencia local · ' + file, () => {
    const result = parseAndValidateExcel(readFileSync('data/plans/' + file), CATALOG_BY_ID);
    const all = new Map(CATALOG_BY_ID);
    for (const ex of result.exercises) all.set(ex.id, ex);
    const ids = new Set(result.exercises.map((e) => e.id));
    for (const week of Object.values(result.plan!.plan_obj.weeks))
      for (const items of Object.values(week)) for (const item of items) ids.add(item.ex_id);
    const missing: string[] = [];
    for (const id of ids) {
      const ex = all.get(id)!;
      const { sketch, pose, art, photo } = guideVisual(id, !!ex.meta_obj.home, ex.meta_obj.media_query);
      expect(guideSteps(id, ex.meta_obj.home).steps, id).toHaveLength(3);
      if (!sketch && !pose && !art && !photo) missing.push(id);
      for (const frame of sketch ?? [])
        expect(renderToStaticMarkup(createElement(MovementSketch, { frame }))).not.toMatch(/undefined|NaN/);
    }
    expect(missing).toEqual([]);
  });
}

it('la guía usa el material y la técnica del ejercicio elegido', () => {
  const home = { unit: 'reps', mode: 'fuerza', material: 'Mesón fijo' } as const;
  const countertop = guideSteps('vit_meson', home, 'pecho_medio');
  expect(countertop.material).toBe('Mesón fijo');
  expect(countertop.steps?.join(' ')).toContain('mesón');
  expect(guideSteps('vit_puente', home, 'gluteo').feel).toBe('Principalmente en los glúteos.');
  expect(guideSteps('press_militar_maq', undefined, 'delt_ant').material).toContain('Máquina');
  expect(guideSteps('press_militar_mancuerna', undefined, 'delt_ant').material).toContain('mancuernas');
  expect(guideSteps('press_militar_maq', home).steps).toBeUndefined();
  expect(guideSteps('vit_meson').steps).toBeUndefined();
  expect(guideSteps('importado').steps).toBeUndefined();
});

import Demo from '@/ui/features/ExerciseDemo';
it('guía de puente con tres pasos, una sola ampliación y búsqueda explícita', () => {
  const html = renderToStaticMarkup(
    createElement(Demo, {
      id: 'vit_puente',
      home: { unit: 'reps', mode: 'fuerza' },
      name: 'Puente de cadera',
      query: 'glute bridge',
      tip: 'puente',
      chip: 'gluteo',
    }),
  );
  expect(html.match(/<li /g)).toHaveLength(3);
  expect(html).toContain('Ampliar Puente de cadera');
  expect(html).toContain('Principalmente en los glúteos.');
  expect(html).toContain('youtube.com/results?search_query=Puente%20de%20cadera');
  expect(html).not.toMatch(/errores frecuentes|cuenta una vez|api\/proxy/i);
});
it('una postura única no inventa un segundo fotograma', () => {
  const html = renderToStaticMarkup(
    createElement(Demo, {
      id: 'vit_nino',
      home: { unit: 's', mode: 'yoga' },
      name: 'Descanso',
      query: 'child pose',
      tip: 'Descanso',
      chip: 'dorsal',
    }),
  );
  expect(html.match(/<img /g)).toHaveLength(1);
  expect(html).toContain('Postura');
});
