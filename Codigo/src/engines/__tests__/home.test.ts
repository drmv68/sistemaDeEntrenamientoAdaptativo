import { describe, expect, it } from 'vitest';
import type { Exercise, PlanItem, SessionItemDTO, SetLog } from '@/types/contracts';
import { homeTarget } from '../home';
import { BaselineEngine } from '../BaselineEngine';
import { VolumeMatrixEngine } from '../VolumeMatrixEngine';
import { movementSeconds } from '../pacing';
import { validateTrainingEvidence } from '../evidence';
import { alternatives } from '../substitution';
import { best } from '../summary';

const plan: PlanItem = { order:1,ex_id:'plancha',sets:2,rep_min:20,rep_max:30,rir:2,rest_s:60,tempo:null,technique:'normal' };
const ex: Exercise = {id:'plancha',name:'Plancha',step_kg:0,is_compound:true,base_ratio:0,
  meta_obj:{home:{unit:'s',mode:'pilates'},muscles:{core:1},substitutes:['gym'],simple_tip:'',tech_science:''}};
describe('Sesiones sin carga externa',()=>{
  it('conserva la cantidad y las series prescritas sin estimar kilos',()=>{
    const engine=new BaselineEngine({sex:'M',weight_kg:78,level:'intermedio'});
    expect(engine.compute({exercise:ex,stepOverride:5,target:{reps:20,rir:2}}).kg).toBe(0);
    const prediction=homeTarget(plan,ex.meta_obj.home!);
    expect(prediction).toMatchObject({kg:0,sets:2,reps:20});
    expect(movementSeconds({plan,prediction,home:{...ex.meta_obj.home,perSide:true}} as SessionItemDTO)).toBe(40);
  });
  it('no infiere una máquina ni confunde Pilates con volumen de hipertrofia',()=>{
    const gym={...ex,id:'gym',base_ratio:0.3,meta_obj:{...ex.meta_obj,home:undefined}};
    const map = new Map([['gym',gym],[ex.id,ex]]);
    expect(alternatives(ex.id,map,true).map(s=>s.id)).toEqual([ex.id]);
    const engine=new VolumeMatrixEngine({exercises:[ex,gym]});
    expect(engine.compute({gym:2,plancha:3}).find(m=>m.muscle==='core')?.direct).toBe(2);
  });
  it('un registro corporal incluso con kilos inválidos no crea récord ni señal de fuerza',()=>{
    const set={homeUnit:'reps',kg:40,reps:8,ex_id:'silla'} as SetLog;
    expect(validateTrainingEvidence(set)).toBe(false);
    expect(best([set]).size).toBe(0);
  });
});
