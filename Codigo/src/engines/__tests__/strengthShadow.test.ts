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
it('la señal de caída requiere esfuerzo explícito y no reescribe el rendimiento medido',()=>{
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

const plan = {ex_id:'press',order:1,sets:3,rep_min:8,rep_max:12,rir:2,rest_s:90,tempo:null,technique:'normal'} as const;
const ctx={step_kg:2.5,is_deload:false,substitutes:[]};
const rows = (counts: number[],kg=50) => counts.map((reps,i)=>({
  ...set, id:'r'+i, set_idx:i+1, kg, reps, rir:2, effort_reported:false,
}));
function complete(prev:ExerciseMemory|undefined,day:string,counts:number[],target=8,kg=50) {
  return new AdaptiveEngine({today:day}).updateMemory(prev,rows(counts,kg),day,3,'normal',plan,kg,target)!;
}
it('ocho semanas iguales no inventan crecimiento en modo automático',()=>{
  let mem=complete(undefined,start,[8,8,8]);
  const initial=mem.shadow!.x;
  for(let i=1;i<8;i++) mem=complete(mem,addDays(start,7*i),[8,8,8]);
  expect(mem.shadow).toMatchObject({x:initial,r:0,lower:8,measured:0});
  expect(Math.exp(mem.shadow!.x)).toBeCloseTo(epley(50,8,2));
});
it('un buen primer intento no oculta el final de la sesión',()=>{
  const full=complete(undefined,start,[12,12,12],12);
  const tired=complete(undefined,start,[12,9,8],12);
  expect(tired.shadow!.x).toBeLessThan(full.shadow!.x);
  expect(tired.shadow!.work).toMatchObject({misses:1,reps:8});
  expect(new AdaptiveEngine({today:later}).predict(plan,tired,50,ctx)).toMatchObject({action:'consolidate',kg:50,reps:8});
});
it('reduce solo un paso después de dos días por debajo del mínimo y lo reevalúa al cumplir',()=>{
  const firstDay=complete(undefined,start,[8,7,6]);
  const engine=new AdaptiveEngine({today:later});
  expect(engine.predict(plan,firstDay,50,ctx).kg).toBe(50);
  const secondDay=complete(firstDay,later,[7,7,7]);
  expect(engine.predict(plan,secondDay,50,ctx)).toMatchObject({kg:47.5,sets:3,action:'consolidate'});
  const recovered=complete(secondDay,addDays(later,7),[8,8,8],8,47.5);
  expect(recovered.shadow!.work?.misses).toBe(0);
});
it('un corte o una sesión parcial separan intentos fallidos',()=>{
  const one=complete(undefined,start,[7,7,7]);
  const interrupted=complete(one,addDays(start,2),[6]);
  expect(complete(interrupted,later,[7,7,7]).shadow!.work?.misses).toBe(1);
  expect(complete(one,addDays(start,14),[7,7,7]).shadow!.work?.misses).toBe(1);
});
it('el modelo previo sin versión queda fuera de la decisión',()=>{
  const legacy={...first,version:undefined,x:Math.log(250)} as unknown as Belief;
  expect(validBelief(legacy)).toBe(false);
  expect(learnSession(legacy,later,rows([8,8,8]),3,50,8)).toEqual(learnSession(undefined,later,rows([8,8,8]),3,50,8));
});
it('cumplir la pauta permite subir sin informar esfuerzo ni añadir series',()=>{
  let mem:ExerciseMemory|undefined;
  const actual=[];
  for(let i=0;i<8;i++){
    const date=addDays(start,i*7);
    const p=new AdaptiveEngine({today:date}).predict(plan,mem,50,ctx);
    expect(p.sets).toBe(3);
    actual.push(p.kg);
    mem=complete(mem,date,Array(3).fill(p.reps),p.reps,p.kg);
  }
  expect(actual).toContain(52.5);
});

// Cargas congeladas de los diez historiales de la auditoría. Un cero representa una pausa.
// La trayectoria real solo se usa para evaluar y generar las repeticiones, nunca como RIR de entrada.
it('controla el error de 147 predicciones sin esfuerzo declarado',()=>{
  const traces=[
    [30.5, 30, 29, 28.5, 29, 29, 29.5, 29.5],
    [34.5, 34, 33, 31.5, 31.5, 32.5, 35, 35, 34, 32.5],
    [38.5, 37.5, 36.5, 35.5, 35.5, 36.5, 38, 38, 37, 35.5, 35.5, 36],
    [42, 41, 39, 38, 38.5, 40, 41.5, 41, 38.5, 37, 37, 39, 40.5],
    [46, 44, 42.5, 41, 0, 0, 0, 42.5, 41, 40, 41, 41.5, 42.5, 43, 44.5],
    [49.5, 47, 46.5, 44.5, 44, 44.5, 48, 48, 46.5, 45, 44, 44.5, 46, 46.5, 44, 43, 42],
    [53.5, 52.5, 51, 50.5, 51, 52.5, 53.5, 54, 53, 52.5, 53, 54, 55, 55.5, 55, 54, 54, 55.5, 57.5],
    [57.5, 56.5, 55, 53, 52.5, 54, 56, 56, 54.5, 52.5, 53.5, 54.5, 56, 56.5, 57, 55, 54, 54.5, 57.5, 58.5],
    [61, 60, 58, 56.5, 56, 57.5, 60.5, 61, 59.5, 58, 57.5, 58.5, 60, 61, 60, 58.5, 57.5, 58.5, 60.5, 61.5, 61, 59],
    [65, 63.5, 61.5, 60, 61, 63.5, 66, 66.5, 64, 61.5, 62, 65, 67.5, 68.5, 66.5, 64, 64, 66.5, 70, 71, 69.5, 66, 66, 67],
  ];
  let count=0, absolute=0, excessive=0;
  const rates=[0,.01,.002,-.004,.004,.003,.006,.002,.001,.005];
  traces.forEach((trace,k)=>{
    let mem:ExerciseMemory|undefined;
    trace.forEach((kg,i)=>{
      if (!kg) return;
      const day=addDays(start,7*i);
      const truth=(40+5*k)*(1+rates[k]!*i+(k===5 && i>=8?-.1:0)+.015*Math.sin(i+k));
      const capacity=repsFor(truth,kg);
      if (mem) {
        const estimate=forecast(mem.shadow!,day)!;
        const error=repsFor(Math.exp(estimate.x),kg)-capacity;
        absolute+=Math.abs(error);
        excessive+=Number(error>2);
        count++;
      }
      const reps=Math.max(1,Math.min(8,Math.floor(capacity)));
      mem=complete(mem,day,[reps,reps,reps],8,kg);
    });
  });
  expect(count).toBe(147);
  expect(absolute/count).toBeLessThan(1.43);
  expect(excessive).toBeLessThanOrEqual(20);
  console.info({count,maeReps:absolute/count,excessive});
});
