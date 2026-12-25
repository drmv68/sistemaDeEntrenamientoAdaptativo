import { expect, it } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { alternatives } from '../substitution';
import { VolumeMatrixEngine } from '../VolumeMatrixEngine';

const pull = CATALOG_BY_ID.get('jalon_ancho')!;
const row = CATALOG_BY_ID.get('remo_mancuerna')!;
const press = CATALOG_BY_ID.get('press_inclinado_30')!;
const neutral = {...pull,id:'jalon_neutro', name:'Jalón neutro'};
const original = {...pull,meta_obj:{...pull.meta_obj,substitutes:[]}};
const catalog = new Map([original,row,press,neutral].map(ex=>[ex.id,ex]));

it('prioriza la misma tracción y excluye otros músculos',()=>{
  expect(alternatives(original.id,catalog,true).map(s=>s.id)).toEqual([original.id,neutral.id,row.id]);
});
it('no inventa sustitutos para técnicas especiales',()=>{
  expect(alternatives(original.id,catalog,false).map(s=>s.id)).toEqual([original.id]);
});
it('respeta el orden declarado aunque exista otro patrón más parecido',()=>{
  const declared = new Map(catalog).set(pull.id,pull);
  expect(alternatives(pull.id,declared,true)[1]?.id).toBe(row.id);
});
it('press inclinado cuenta pecho superior directo y tríceps indirecto',()=>{
  const rows = new VolumeMatrixEngine({exercises:[press]}).compute({[press.id]:4});
  expect(rows.find(r=>r.muscle==='pecho_sup')).toMatchObject({direct:4,fractional:4});
  expect(rows.find(r=>r.muscle==='triceps')).toMatchObject({indirect:4,fractional:2});
});
