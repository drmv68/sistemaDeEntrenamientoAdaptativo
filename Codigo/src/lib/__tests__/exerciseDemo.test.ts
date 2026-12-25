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

import { illustrated, illustrationFor } from '../illustrations';
it('solo resuelve láminas locales existentes y ligeras', () => {
  expect(illustrated.size).toBeGreaterThanOrEqual(65);
  for (const id of illustrated) {
    const file = readFileSync('public' + illustrationFor(id)!.url, 'utf8');
    expect(file).toContain('data:image/webp;base64,UklGR');
    expect(file.length).toBeLessThan(55000);
  }
  expect(illustrationFor('../press')).toBeNull();
});
it('distingue variantes, posturas y silla de apoyo', () => {
  expect(illustrationFor('close grip lat pulldown')).not.toEqual(illustrationFor('lat pulldown'));
  expect(illustrationFor('knee push up')).not.toEqual(illustrationFor('push up'));
  expect(illustrationFor('downward facing dog')?.label).toBe('Postura');
  expect(poseFor('chair squat')?.seat).toBe(true);
  expect(poseFor('Perro boca abajo')).toBe(poseFor('downward facing dog'));
});
it('vincula las búsquedas del Excel con su equipo y el número de posiciones', () => {
  expect(illustrationFor('cable glute kickback')?.url).toBe('/guias/cable-kickback.svg');
  expect(illustrationFor('machine glute kickback')?.url).toBe('/guias/machine-glute-kickback.svg');
  expect(illustrationFor('45 degree back extension glutes')?.url).toBe('/guias/back-extensions.svg');
  expect(illustrationFor('reverse barbell curl')?.url).toBe('/guias/reverse-curl.svg');
  expect(illustrationFor('incline treadmill walk')?.label).toBe('Postura');
  expect(illustrationFor('cable rear delt fly')).toBeNull();
});
