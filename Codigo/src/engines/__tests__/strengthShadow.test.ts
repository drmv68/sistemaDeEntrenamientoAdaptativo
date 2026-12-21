import {it,expect} from 'vitest';
import {AdaptiveEngine} from '../AdaptiveEngine';
import {observe,forecast,validBelief,learnSession,normal,type Belief} from '../strengthShadow';
import {addDays,epley,loadFor,repsFor} from '../math';
import type {ExerciseMemory,SetLog} from '@/types/contracts';

const start='2026-01-01';
const first=observe(undefined,start,50,8,2)!;
const later=addDays(start,7);
const set: SetLog={id:'s',ex_id:'press',confirmed:true,source:'watch',kg:50,reps:8,
  rir:3,pain:null,tech:null,set_idx:1,done_at:start+'T12:00:00Z'};
it('una repetición no añade fuerza ficticia',()=>{
  expect(epley(100,1)).toBe(100);
  expect(loadFor(100,1)).toBe(100);
  expect(repsFor(100,100)).toBe(1);
});
it('un toque conserva el mínimo y no inventa esfuerzo',()=>{
  const m=learnSession(undefined,start,[set],1)!;
  expect(Math.exp(m.x)).toBeCloseTo(epley(50,8,0));
  expect(m).toMatchObject({measured:0,lower:1,cusum:0});
  expect(learnSession(undefined,start,[{...set,rir:0}],1)).toEqual(m);
});
it('ignora series incompletas, dolor, duplicados, días atrasados y datos estimados',()=>{
  for(const s of [{...set,pain:2 as const},{...set,confirmed:false},{...set,kg:Infinity},
    {...set,confidence_level:'estimated' as const},{...set,set_idx:2}])
    expect(learnSession(first,later,[s],1)).toEqual(first);
  expect(learnSession(first,later,[set],2)).toEqual(first);
  expect(learnSession(first,start,[set],1)).toEqual(first);
  expect(observe(first,'2025-11-01',90,8,0)).toEqual(first);
});
it('un descanso aumenta la incertidumbre y amortigua el impulso',()=>{
  const v=observe(first,later,55,8,1)!;
  const after=forecast(v,addDays(later,60))!;
  expect(after.a).toBeGreaterThan(v.a);
  expect(Math.abs(after.r)).toBeLessThan(Math.abs(v.r));
});
it('resiste extremos, estados dañados y series largas',()=>{
  expect(observe(first,later,NaN,10)).toBe(first);
  expect(validBelief({...first,b:5})).toBe(false);
  expect(validBelief(observe({...first,x:NaN},later,40,8))).toBe(true);
  expect(validBelief(observe(first,later,999,20))).toBe(true);
  expect(observe(first,later,40,25,1)!.a).toBeGreaterThan(observe(first,later,40,8,1)!.a);
});
it('la señal de caída requiere esfuerzo explícito y no cambia la decisión activa',()=>{
  const engine=new AdaptiveEngine({today:later});
  const m=engine.updateMemory(undefined,[set],start,1)!;
  const measured=observe(first,later,35,8,0)!;
  expect(measured.cusum).toBeGreaterThan(0);
  expect(observe(first,later,35,8)!.cusum).toBe(0);
  const a=engine.updateMemory({...m,shadow:measured},[set],addDays(later,7),1)!;
  const b=engine.updateMemory({...m,shadow:undefined},[set],addDays(later,7),1)!;
  expect({...a,shadow:undefined}).toEqual({...b,shadow:undefined});
});

// Comparación prospectiva contra fuerza sintética conocida, antes de cada observación.
it('simula diez historiales reproducibles de 8 a 24 semanas',()=>{
  let count=0,error=0,baseline=0,brier=0,covered=0;
  for(let k=0;k<10;k++){
    let mem:ExerciseMemory|undefined, belief:Belief|undefined;
    const engine=new AdaptiveEngine({today:start});
    const weeks=8+Math.round(16*k/9);
    for(let i=0;i<weeks;i++){
      if(k===4 && i>=4 && i<7) continue;
      const date=addDays(start,i*7);
      const truth=(40+5*k)*(1+[0,.01,.002,-.004,.004,.003,.006,.002,.001,.005][k]!*i
        +(k===5 && i>=8?-.1:0)+.015*Math.sin(i+k));
      const kg=Math.round((mem?.ewma ?? (40+5*k)) * (0.74+0.025*Math.cos(i))*2)/2;
      if(belief && mem){
        const pred=forecast(belief,date)!;
        const threshold=epley(kg,10);
        const p=normal((pred.x-Math.log(threshold))/Math.sqrt(pred.a+.05**2));
        brier+=(p-Number(truth>=threshold))**2;
        covered+=Number(Math.abs(Math.log(truth)-pred.x)<=1.28155*Math.sqrt(pred.a));
        error+=Math.abs(repsFor(Math.exp(pred.x),kg)-repsFor(truth,kg));
        baseline+=Math.abs(repsFor(mem.ewma,kg)-repsFor(truth,kg));
        count++;
      }
      const capacity=Math.floor(repsFor(truth,kg));
      const reps=Math.max(1,Math.min(8,capacity));
      const sample={...set,kg,reps,rir:Math.min(5,Math.max(0,capacity-reps)),effort_reported:k%3===0 || i%4===1,done_at:date+'T12:00:00Z'};
      mem=engine.updateMemory(mem,[sample],date,1)!;
      belief=mem.shadow;
      expect(validBelief(belief)).toBe(true);
    }
    engine.dispose();
  }
  expect(count).toBe(147);
  expect(Number.isFinite(error+baseline+brier)).toBe(true);
  expect(brier/count).toBeLessThanOrEqual(1);
  console.info({count,error:error/count,baseline:baseline/count,brier:brier/count,coverage:covered/count});
});
