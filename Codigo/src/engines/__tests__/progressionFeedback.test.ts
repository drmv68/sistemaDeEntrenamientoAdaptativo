import { expect, it } from 'vitest';
import type { ExerciseMemory, PlanItem, SessionLog, SetLog } from '@/types/contracts';
import { AdaptiveEngine } from '../AdaptiveEngine';
import { dailyAdjustment } from '../daily';
import { rebuildExerciseMemory } from '../evidence';
import { recentAttempts } from '../progression';
import { addDays } from '../math';

const plan: PlanItem = { ex_id:'press', sets:3, order:1, rep_min:8, rep_max:12, rir:2,
  technique:'normal', rest_s:90, tempo:null };
const start = '2026-09-01';

function day(previous?: ExerciseMemory, options: {
  date?: string; load?: number; step?: number; reps?: number[]; first?: Partial<SetLog>;
  source?: 'watch' | 'web'; protectedDay?: boolean; item?: PlanItem;
} = {}) {
  const date = options.date ?? (previous ? addDays(previous.updated, 7) : start);
  const engine = new AdaptiveEngine({ today:date, goal:'muscle', level:'intermedio' });
  const item = options.item ?? plan;
  const proposal = engine.predict(item, previous, options.load ?? 10, {
    step_kg:options.step ?? 2.5, is_deload:false, substitutes:[],
  });
  const sets: SetLog[] = (options.reps ?? Array(3).fill(Math.max(12, proposal.reps))).map((reps,i) => ({
    id:date+'-'+i, set_idx:i+1, ex_id:item.ex_id, kg:proposal.kg, reps, source:options.source ?? 'web',
    confirmed:true, tech:null, pain:null, rir:proposal.rir, effort_reported:false,
    done_at:date+'T12:00:00Z', ...(i===0 ? options.first : {}),
  }));
  const memory = engine.updateMemory(previous, sets, date, proposal.sets, item.technique,
    {...item,rir:proposal.rir}, proposal.kg, proposal.reps, options.protectedDay)!;
  engine.dispose();
  return { date, proposal, memory, sets };
}

it.each(['watch','web'] as const)('en %s dos topes confirmados permiten dos pasos intermedios sin añadir series', source => {
  const first = day(undefined,{ source });
  const second = day(first.memory,{ source });
  expect(second.proposal).toMatchObject({ kg:10, reps:12, sets:3 });
  const third = day(second.memory,{ source });
  expect(third.proposal).toMatchObject({ kg:10, reps:13, sets:3, bridge:true });
  const fourth = day(third.memory,{ source });
  expect(fourth.proposal).toMatchObject({ kg:10, reps:14, sets:3, bridge:true });
  expect(fourth.memory).toMatchObject({ last_tech:null, last_pain:null });
  const hold = day(fourth.memory,{ source }).proposal;
  expect(hold).toMatchObject({ action:'hold', kg:10, reps:14, sets:3, bridge:true });
  expect(hold.reason_simple).toContain('1 kg');
  expect(day(fourth.memory,{ step:1 }).proposal).toMatchObject({ kg:11, reps:8 });
  const basis = { base:hold, limit:12, tech:null, lastKg:10 };
  for (const adjusted of [dailyAdjustment(basis,{ sleep_h:4, energy:1, pain:0 }),
    dailyAdjustment({...basis,local:true}), dailyAdjustment(basis,{ sleep_h:8, energy:4, pain:1 })]) {
    expect(adjusted).toMatchObject({ kg:10, reps:12, sets:3 });
    expect(adjusted.bridge).toBeUndefined();
  }
});

it.each([[50,5,55,60],[25,2.5,27.5,30]])('supera el estancamiento de %i kg con paso de %i solo si logra el trabajo', (load,step,mid,next)=>{
  let memory: ExerciseMemory | undefined;
  const result = [];
  for (let i=0;i<7;i++) {
    const d = day(memory,{ load,step });
    result.push([d.proposal.kg,d.proposal.reps]);
    memory = d.memory;
  }
  expect(result).toEqual([[load,8],[load,12],[mid,8],[mid,12],[mid,13],[mid,14],[next,8]]);
});

it('repetir 12 tras fallar 13 no aumenta la fuerza estimada ni provoca una subida de peso',()=>{
  let memory: ExerciseMemory | undefined;
  const reps = [];
  for (let i=0;i<14;i++) {
    const d = day(memory,{ load:50,step:5,reps:[12,12,12] });
    reps.push(d.proposal.reps);
    expect(d.proposal.kg).toBeLessThanOrEqual(55);
    if (i>4) expect(d.memory.shadow!.x).toBeLessThanOrEqual(memory!.shadow!.x);
    memory = d.memory;
  }
  expect(reps.slice(4,8)).toEqual([13,12,12,13]);
});

it('una sola serie corta basta y una marca real libera el siguiente paso antes de tiempo',()=>{
  const top = day(day().memory).memory;
  const miss = day(top,{ reps:[13,13,12] });
  expect(miss.memory.extraMiss?.target).toBe(13);
  const achieved = day(miss.memory,{ reps:[13,13,13] });
  expect(achieved.proposal).toMatchObject({ action:'consolidate', kg:10, reps:12 });
  expect(achieved.memory.extraMiss).toBeUndefined();
  expect(day(achieved.memory).proposal.reps).toBe(14);
});

it.each([6,7])('ajusta el reintento según la peor serie (%i de 8) y olvida el fallo al consolidar', reps=>{
  let memory = day(day(undefined,{ load:50 }).memory).memory;
  for(let i=0;i<2;i++) {
    const d = day(memory,{ reps:[8,8,reps] });
    expect(d.proposal).toMatchObject({ kg:52.5,reps:8 });
    expect(d.memory.stepMiss).toMatchObject({ from:50, to:52.5, shortBy:8-reps });
    memory = d.memory;
  }
  const lower = day(memory);
  expect(lower.proposal).toMatchObject({ kg:50, action:'consolidate' });
  const top = day(lower.memory).memory;
  expect(day(top,{ step:1 }).proposal.kg).toBe(51);
  const plusOne = day(top);
  expect(plusOne.proposal).toMatchObject({ kg:50, reps:13 });
  const following = day(plusOne.memory);
  if (reps===6) expect(following.proposal).toMatchObject({ kg:50, reps:14 });
  const retry = reps===6 ? day(following.memory) : following;
  expect(retry.proposal).toMatchObject({ kg:52.5, reps:8 });
  expect(retry.memory.stepMiss).toBeUndefined();
});

it('ignora una jornada parcial, protegida o con peso editado al aprender el tamaño del salto',()=>{
  const top = day(day(undefined,{load:50}).memory).memory;
  for (const change of [{reps:[7]}, {protectedDay:true}, {first:{kg:50}}, {first:{pain:2 as const}},
    {first:{tech:2 as const}}, {first:{confirmed:false}}]) {
    const attempt = day(top,{ reps:[8,8,6], ...change });
    expect(attempt.memory.stepMiss).toBeUndefined();
  }
});

it('no une fechas iguales, pausas, días protegidos ni series con alertas para exigir más',()=>{
  const m = day().memory;
  for (const change of [{ date:start }, { date:addDays(start,8) }, { protectedDay:true },
    { reps:[12,12] }, { first:{ pain:1 as const } }, { first:{ tech:3 as const } },
    { first:{ effort_reported:true,rir:0 } }, { first:{ confirmed:false } },
    { first:{ confidence_level:'estimated' as const } }]) {
    const prior = day(m,change).memory;
    expect(day(prior).proposal.bridge).toBeUndefined();
  }
  const top = day(m).memory;
  expect(day(top,{ item:{ ...plan,tempo:'3-1-1-0' } }).proposal.bridge).toBeUndefined();
  expect(day(top,{ item:{ ...plan,technique:'drop_set' } }).proposal.bridge).toBeUndefined();
  expect(day(top,{ first:{homeUnit:'reps'} }).memory.last_complete).toBe(false);
});

it('reconstruye la memoria desde las fichas originales, incluida la protección y la corrección',()=>{
  const logs: SessionLog[] = [];
  let previous: ExerciseMemory | undefined;
  for(let i=0;i<5;i++) {
    const protectedDay = i===1;
    const {date,proposal,sets,memory} = day(previous,{ protectedDay, reps:[12,12,12] });
    logs.push({ id:date, session_date:date, user_id:'demo',plan_id:'gym',week_num:i+1,day_key:'mar',
      closed_at:date+'T13:00:00Z',status:'solid',log_obj:{
        sets,swaps:{},checkin:{pain:0,sleep_h:8,energy:4},progressionProtected:protectedDay,
        targets:{press:{plan,prediction:proposal}},
      } });
    previous = memory;
  }
  const engine = new AdaptiveEngine({today:addDays(start,30)});
  const replay = () => rebuildExerciseMemory('press',undefined,[...logs].reverse(),engine).candidate;
  expect(replay()).toEqual(previous);
  expect(previous?.extraMiss?.target).toBe(13);
  for (const s of logs.at(-1)!.log_obj.sets) s.reps=13;
  const corrected = replay()!;
  expect(corrected.extraMiss).toBeUndefined();
  expect(day(corrected).proposal.reps).toBe(14);
  engine.dispose();
});

it('un salto grande conserva las repeticiones logradas mientras espera una segunda marca suficiente',()=>{
  let memory: ExerciseMemory | undefined;
  const proposals = [];
  for (let i=0;i<8;i++) {
    const d = day(memory,{load:20});
    proposals.push([d.proposal.kg,d.proposal.reps]);
    memory=d.memory;
  }
  expect(proposals.slice(3,7)).toEqual(Array(4).fill([20,14]));
  expect(proposals[7]).toEqual([22.5,8]);
});

it('un día con cansancio o esfuerzo explícito al límite no justifica subir ni con técnica evaluada',()=>{
  const rated = (rir:number) => ({ tech:5 as const,pain:0 as const,ratings_explicit:true,
    effort_reported:true, rir });
  const engine = new AdaptiveEngine({today:addDays(start,1)});
  const rows = day().sets.map(s=>({...s,...rated(2),kg:50}));
  for (const protect of [true,false]) {
    const sets=rows.map((s,i)=>i===2 && !protect ? {...s,...rated(0)} : s);
    const memory=engine.updateMemory(undefined,sets,start,3,'normal',plan,50,8,protect)!;
    expect(engine.predict(plan,memory,50,{is_deload:false,step_kg:2.5,substitutes:[]}).action)
      .toBe(protect ? 'hold' : 'consolidate');
  }
  engine.dispose();
});

it('caducan los intentos y un cambio de rango rompe la referencia previa',()=>{
  const memory = day().memory;
  memory.stepMiss={from:10,to:12.5,before:12,shortBy:2,date:start};
  memory.extraMiss={kg:10,target:13,date:start};
  expect(recentAttempts(memory,addDays(start,14)).extraMiss).toBeDefined();
  expect(recentAttempts(memory,addDays(start,15)).extraMiss).toBeUndefined();
  expect(recentAttempts(memory,addDays(start,28)).stepMiss).toBeDefined();
  expect(recentAttempts(memory,addDays(start,29)).stepMiss).toBeUndefined();
  const changed = day(memory,{item:{...plan,rep_max:15}}).memory;
  expect(changed.stepMiss).toBeUndefined();
  expect(changed.extraMiss).toBeUndefined();
});
