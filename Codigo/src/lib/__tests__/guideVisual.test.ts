import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { MovementSketch } from '@/ui/features/MovementSketch';
import { parseAndValidateExcel } from '../excelPlanParser';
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
      if (!sketch && !pose && !art && !photo) missing.push(id);
      for (const frame of sketch ?? [])
        expect(renderToStaticMarkup(createElement(MovementSketch, { frame }))).not.toMatch(/undefined|NaN/);
    }
    expect(missing).toEqual([]);
  });
}
