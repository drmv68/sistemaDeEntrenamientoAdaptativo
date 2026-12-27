import {expect,it} from 'vitest';
import {dailyAdjustment,dailyState} from '../daily';
import {ReadinessEngine} from '../ReadinessEngine';
import {recoveryLight,sensitiveZones} from '../recovery';
import {AdaptiveEngine} from '../AdaptiveEngine';
import type {CheckIn, Exercise, ExerciseMemory, PlanItem, Prediction} from '@/types/contracts';

const date='2026-12-20';
const basis={base:{kg:50,sets:3,reps:12,rir:2,action:'reps_up',reason_simple:''} as Prediction,
  lastKg:50,lastReps:10,limit:12,tech:5};
it('protege peso y repeticiones en los 380 chequeos de la interfaz',()=>{
  const r=new ReadinessEngine();
  let count=0;
  for(let sleep_h=3;sleep_h<=12;sleep_h+=0.5)
    for(const energy of [1,2,3,4,5] as const)
      for(const pain of [0,1,2,3] as const){
        const check:CheckIn={sleep_h,energy,pain};
        const {status}=r.compute({checkin:check,perf:[]});
        if(recoveryLight(check)?.color==='red') expect(status).toBe('tired');
        if(dailyState(check)!=='protect')continue;
        expect(dailyAdjustment(basis,check)).toMatchObject({action:'hold',kg:50,reps:10});
        expect(dailyAdjustment({...basis,base:{...basis.base,action:'up',kg:55}},check).kg).toBe(50);
        count++;
      }
  expect(count).toBe(302);
});
const mem={last_kg:10,ewma:14,last_reps:[10,10,10],last_pain:3,updated:date,drops_in_row:0} as ExerciseMemory;
it('la protección local caduca y no se extiende a músculos secundarios ni a casa',()=>{
  const catalog=new Map([['ext',{meta_obj:{muscles:{triceps:1,core:0.5}}} as Exercise],
    ['casa',{meta_obj:{home:{unit:'reps'},muscles:{gluteo:1}}} as Exercise]]);
  expect([...sensitiveZones({ext:mem,casa:mem},catalog,date)]).toEqual(['triceps']);
  expect(sensitiveZones({ext:mem},catalog,'2026-12-24').size).toBe(0);
  expect(dailyAdjustment({...basis,local:true},{sleep_h:8,energy:5,pain:0}).action).toBe('hold');
});
it('evita doble ajuste moderado y nunca promete una reducción ficticia',()=>{
  const engine=new AdaptiveEngine({today:date});
  const item={ex_id:'press',rep_min:10,rep_max:15,rir:2,sets:3,technique:'normal'} as PlanItem;
  const ctx={is_deload:false,step_kg:2.5,substitutes:[],painRange:true};
  expect(engine.predict(item,{...mem,last_pain:2},10,ctx)).toMatchObject({kg:7.5,reps:10});
  const strong=engine.predict(item,mem,10,ctx);
  expect(strong.kg).toBeLessThan(10);
  expect(strong.reason_simple).not.toContain('%');
});
