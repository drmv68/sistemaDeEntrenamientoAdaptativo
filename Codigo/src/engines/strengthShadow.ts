// Modelo en sombra. Ninguna decisión de carga o volumen lee estos valores.
import { clamp, epley } from './math';
import { validateTrainingEvidence } from './evidence';
import type { SetLog } from '@/types/contracts';

export type Belief = {
  date: string;
  x: number; r: number; // log kg, log kg por día
  a: number; b: number; d: number; // P simétrica [a b; b d]
  measured: number; lower: number; cusum: number;
};
const time = (date: string) => Date.parse(date+'T00:00:00Z');
export function validBelief(v?: Belief): v is Belief {
  return !!v && [time(v.date),v.x,v.r,v.a,v.b,v.d,v.cusum].every(Number.isFinite)
    && [v.measured,v.lower].every(n=>Number.isSafeInteger(n) && n>=0)
    && Math.abs(v.x)<12 && Math.abs(v.r)<=0.01 && v.cusum>=0 && v.cusum<=12
    && v.a>0 && v.a<=1 && v.d>0 && v.d<=0.001 && v.a*v.d>v.b*v.b;
}
function bounded(v: Belief) {
  const a=clamp(v.a,1e-7,1), d=clamp(v.d,1e-10,0.001);
  const cap=0.999*Math.sqrt(a*d);
  return {...v,a,d,b:clamp(v.b,-cap,cap),r:clamp(v.r,-0.01,0.01)};
}
// Parámetros iniciales para validación, no umbrales de prescripción.
export function forecast(v: Belief, date: string) {
  if (!validBelief(v)) return;
  const days=(time(date)-time(v.date))/86400000;
  if (!Number.isFinite(days) || days<0) return;
  const decay=Math.exp(-days/28), h=28*(1-decay);
  const next=bounded({...v,date,x:v.x+h*v.r,r:v.r*decay,
    a:v.a+2*h*v.b+h*h*v.d+days*0.00004,
    b:decay*(v.b+h*v.d),d:decay*decay*v.d+0.000004*(1-decay*decay),
    cusum:days>7?0:v.cusum});
  return validBelief(next)?next:undefined;
}
const density=(x:number)=>Math.exp(-x*x/2)/Math.sqrt(2*Math.PI);
export function normal(x:number):number {
  const k=1/(1+0.2316419*Math.abs(x));
  const tail=density(x)*k*(0.31938153+k*(-0.356563782+k*(1.781477937+k*(-1.821255978+k*1.330274429))));
  return x<0?tail:1-tail;
}

export function observe(prior: Belief | undefined, date:string, kg:number, reps:number,
  effort?:number, corrected=false): Belief | undefined {
  const old=validBelief(prior)?prior:undefined;
  if (!Number.isFinite(time(date)) || (old && date<=old.date) ||
      !Number.isFinite(kg) || kg<=0 || kg>1000 || !Number.isInteger(reps) || reps<1 || reps>30 ||
      (effort!==undefined && (!Number.isFinite(effort) || effort<0 || effort>5))) return old;
  const measured=effort!==undefined;
  const c=Math.log(epley(kg,reps,effort ?? 0));
  const sigma=(measured?0.05:0.09)*(1+Math.max(0,reps-12)/12);
  const priorDay=old && forecast(old,date);
  if (!priorDay) {
    const initial={date,x:c,r:0,a:measured?sigma**2:0.04,b:0,d:0.000004,
      measured:Number(measured),lower:Number(!measured),cusum:0};
    return validBelief(initial)?initial:old;
  }
  const {x,r,a,b,d}=priorDay;
  const variance=a+sigma*sigma, s=Math.sqrt(variance);
  const z=clamp((c-x)/s,-6,6);
  const q=corrected?0.02:0.25;
  const lambda=(1-q)*density(z)/(q+(1-q)*normal(-z));
  const shift=(measured?z:lambda)/s;
  const scale=(measured?1:lambda*(lambda-z))/variance;
  const next=bounded({...priorDay,x:x+a*shift,r:r+b*shift,
    a:a-a*a*scale,b:b-a*b*scale,d:d-b*b*scale,
    measured:priorDay.measured+Number(measured),lower:priorDay.lower+Number(!measured),
    cusum:measured?clamp(priorDay.cusum-z-0.5,0,12):priorDay.cusum});
  return validBelief(next)?next:old;
}

// Una observación por fecha. Evitar contar las miniseries como pruebas independientes.
export function learnSession(prior:Belief|undefined,date:string,sets:readonly SetLog[],
  expected:number|undefined,proposed?:number) {
  const old=validBelief(prior)?prior:undefined;
  if (!sets.length || sets.length!==expected || !sets.every((v,i)=>validateTrainingEvidence(v)
    && v.confirmed===true && v.set_idx===i+1 && v.ex_id===sets[0]!.ex_id
    && !(typeof v.pain==='number' && v.pain>=2))) return old;
  const first=sets[0]!;
  return observe(old,date,first.kg,first.reps,first.effort_reported===true?first.rir:undefined,
    typeof proposed==='number' && proposed>0 && first.kg!==proposed);
}
