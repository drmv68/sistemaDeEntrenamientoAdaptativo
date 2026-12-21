import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import { demoFor, sameMovement } from '../exerciseDemo';
it('cada ejercicio del catálogo con consulta tiene imagen local', () => {
  for (const ex of EXERCISE_CATALOG) {
    const q = ex.meta_obj.media_query;
    if (!q) continue;
    const demo = demoFor(q);
    expect(demo, q).toBeTruthy();
    expect(readFileSync('public' + demo!.url, 'utf8')).toContain('data:image/webp;base64,');
  }
});
it('descarta variantes desconocidas y coincidencias parciales', () => {
  expect(sameMovement('incline dumbbell press', 'Dumbbell Incline Press')).toBe(true);
  expect(sameMovement('leg press', 'calf press on leg press')).toBe(false);
  expect(demoFor('constructor')).toBeNull();
});
