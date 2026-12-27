import { expect,it } from 'vitest';
import type { ExerciseMemory, SetLog } from '@/types/contracts';
import { AdaptiveEngine } from '../AdaptiveEngine';
import { addDays } from '../math';
import { diagnose } from '../insights';
import { responseStats } from '../repFeedback';

const start='2026-01-05';
const plan={ex_id:'press',order:1,sets:3,rep_min:8,rep_max:12,rir:2,rest_s:90,tempo:null,technique:'normal'} as const;
const ctx={step_kg:2.5,is_deload:false,substitutes:[]};
function train(day:number, prev?:ExerciseMemory, change?:Partial<SetLog>, protect=false, target?:number) {
  const date=addDays(start,day);
  const engine=new AdaptiveEngine({today:date});
  const p=engine.predict(plan,prev,40,ctx);
  const sets:SetLog[]=[1,2,3].map(i=>({id:date+'-'+i,ex_id:'press',source:'watch',confirmed:true,
    pain:null,tech:null,kg:40,reps:10,rir:p.rir,effort_reported:false,set_idx:i,
    done_at:date+'T12:00:00Z',...(i===3?change:{})}));
  const memory=engine.updateMemory(prev,sets,date,3,'normal',plan,p.kg,target??p.reps,protect)!;
  engine.dispose();
  return {p,memory};
}
it('dos subidas fallidas alternadas con recuperaciones dan una consolidación extra y luego reintentan',()=>{
  let prev:ExerciseMemory|undefined;
  const trace=[];
  for(let i=0;i<7;i++){
    const {p,memory}=train(i*4,prev);
    trace.push(p.reps);
    expect(p.kg).toBe(40);
    expect(p.sets).toBe(3);
    prev=memory;
  }
  expect(trace).toEqual([8,11,10,11,10,10,11]);
  expect(responseStats(prev!)).toMatchObject({count:6,met:3,shortfall:0.5});
});
it('la corrección sustituye el intento, con la peor serie y el objetivo original',()=>{
  const prior=train(0).memory;
  const missed=train(7,prior,{reps:8},false,10).memory;
  const corrected=train(7,prior,{reps:10},false,10).memory;
  expect(responseStats(missed)).toMatchObject({last:{target:10,done:8,kg:40},met:1});
  expect(responseStats(corrected)).toMatchObject({count:2,met:2,shortfall:0});
  expect(train(7,corrected).memory.responses).toEqual(corrected.responses);
});
it('separa cambios de peso, dolor, cansancio, registros tardíos, parciales, estimaciones y casa',()=>{
  const m=train(0).memory;
  for (const change of [{kg:35},{pain:1 as const},{tech:2 as const},{late_entry:true},
    {confirmed:false},{homeUnit:'reps' as const},{confidence_level:'estimated' as const}])
    expect(train(7,m,change).memory.responses).toEqual(m.responses);
  expect(train(7,m,{},true).memory.responses).toEqual(m.responses);
  expect(train(49,m).memory.responses).toHaveLength(1);
});
const history=(values:number[])=>values.map((e1rm,i)=>({e1rm,date:addDays(start,i*7)}));
it('calcula cada error con el pronóstico que había antes del dato nuevo',()=>{
  const sequence=history([50,52,54,56,58,60,59,57,62,65,67,66]);
  let absolute=0,signed=0;
  for(let i=2;i<sequence.length;i++){
    const prior=sequence.slice(0,i);
    const before=diagnose(prior).forecast;
    const prediction=before ? before.anchor+before.slope : prior.at(-1)!.e1rm;
    const error=prediction-sequence[i]!.e1rm;
    signed+=error;
    absolute+=Math.abs(error);
  }
  const result=diagnose(sequence);
  expect(result.mae).toBe(Math.round(absolute)/10);
  expect(result.bias).toBe(Math.round(signed)/10);
  expect(diagnose([...sequence,{date:addDays(start,100),e1rm:500,partial:true},
    {date:addDays(start,120),e1rm:600,test:true}])).toEqual(result);
});
it('contrasta 180 estimaciones futuras con la última marca en diez perfiles sintéticos',()=>{
  let baseline=0,error=0,count=0;
  for(let k=0;k<10;k++){
    const points=history(Array.from({length:22},(_,i)=>45+5*k+
      i*[0,1,0.5,-0.5,0,0,0.4,0.2,1.2,-0.3][k]!+
      (k===5 && i>=9?-4:0)+Math.sin(i*2+k)*(k%3)*0.5));
    for(let i=4;i<points.length;i++){
      const fit=diagnose(points.slice(Math.max(i-12,0),i)).forecast!;
      const real=points[i]!.e1rm;
      baseline+=Math.abs(real-points[i-1]!.e1rm);
      error+=Math.abs(real-fit.anchor-fit.slope);
      count++;
    }
  }
  console.info({count,maeKg:error/count,baselineKg:baseline/count});
  expect(count).toBe(180);
  expect(error).toBeLessThan(baseline);
});
