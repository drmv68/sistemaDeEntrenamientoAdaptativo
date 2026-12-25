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
import {poses,poseFor} from '../poseLibrary';
it('cada ilustración tiene dos posiciones y se encuentra desde la plantilla',()=>{
  for(const pose of poses){
    expect(poseFor(pose.query)).toBe(pose);
    expect(poseFor(pose.name)).toBe(pose);
    expect(pose.end).not.toEqual(pose.start);
  }
  for(const group of ['Yoga','Pilates','Peso corporal'])
    expect(poses.filter(p=>p.group===group)).toHaveLength(3);
  expect(poseFor('press')).toBeUndefined();
});
it('conserva la imagen local y avisa sobre variantes',()=>{
  expect(demoFor('straight-arm pulldown')?.url).toContain('Straight-Arm');
  expect(demoFor('rope hammer curl')?.variant).toBeTruthy();
});
