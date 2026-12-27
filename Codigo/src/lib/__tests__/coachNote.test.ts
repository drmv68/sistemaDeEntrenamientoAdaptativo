import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AdaptiveEngine } from '@/engines/AdaptiveEngine';
import { refreshDaily } from '@/engines/daily';
import { homePlan } from '@/engines/home';
import { diagnose } from '@/engines/insights';
import { comparableSeries } from '@/lib/strengthView';
import { withCoachReferences } from '@/services/coachReferences';
import { emptyUserState, type SessionItemDTO, type SetLog, type StrengthSeries } from '@/types/contracts';
import { CoachNote } from '@/ui/features/CoachNote';
import { StrengthBrief } from '@/ui/features/ProgressBrief';

const date = '2026-12-20', today = '2026-12-27';
const plan = {ex_id:'press',order:1,sets:3,rep_min:8,rep_max:12,rir:2,rest_s:90,tempo:null,technique:'normal'} as const;
const sets: SetLog[] = [12,11,10].map((reps,i) => ({ id:String(i), set_idx:i+1, kg:50, reps, rir:2,
  tech:5, pain:0, ex_id:'press', confirmed:true, effort_reported:false, done_at:date+'T12:00Z' }));
function example(kg = 50, rows = sets) {
  const engine = new AdaptiveEngine({today});
  const mem = engine.updateMemory(undefined,rows,date,3,'normal',plan,kg,10)!;
  const state = emptyUserState();
  state.e1rm_map.press = mem;
  const prediction = engine.predict(plan, mem, 50, {is_deload:false, step_kg:2.5, substitutes:[]});
  const item:SessionItemDTO = {ex_id:'press', original_ex_id:'press', chip:'pecho_medio', name:'Press',
    plan, prediction, done:[], substitutes:[], step_kg:2.5, layer1:{tip:''},
    layer2:{tech:'',science:'',e1rm:mem.e1rm}};
  return {item, mem, state};
}
const html = (item:SessionItemDTO, reps=item.prediction.reps, kg=item.prediction.kg) =>
  renderToStaticMarkup(createElement(CoachNote,{item,reps,kg}));

it('enseña lo confirmado, con la meta anterior y el intervalo real de repeticiones, sin tocar memoria ni receta',()=>{
  const {item,state} = example();
  const before = structuredClone({item,state});
  const card = withCoachReferences([item],state,today)[0]!;
  expect(card.reference).toEqual({date,low:10,high:12,kg:50,target:10});
  expect(html(card)).toContain('50 kg · 10–12 reps');
  expect(html(card)).toContain('Podías tener margen');
  expect(html(card)).toContain('/progreso?ejercicio=press');
  expect({item,state}).toEqual(before);
  expect(card.prediction).toBe(item.prediction);
});
it('si el usuario cambió de peso no acredita la meta prevista',()=>{
  const {item,state}=example(45);
  expect(withCoachReferences([item],state,today)[0]?.reference?.target).toBeUndefined();
});
it('oculta la comparación al cambiar de máquina, dividir la sesión, cambiar el ritmo o volver de una pausa',()=>{
  const {item,state}=example();
  const others:SessionItemDTO[] = [{...item,ex_id:'otro'},{...item,split:'current'},
    {...item,plan:{...plan,tempo:'3-1-1-0'}}];
  expect(withCoachReferences(others,state,today).every(i=>!i.reference)).toBe(true);
  for (const d of [date,'2026-12-28']) expect(withCoachReferences([item],state,d)[0]?.reference).toBeUndefined();
});
it('una sesión incompleta o una marca por confirmar no se muestra como precedente',()=>{
  const {item,state,mem}=example(50,sets.slice(0,2));
  expect(withCoachReferences([item],state,today)[0]?.reference).toBeUndefined();
  mem.last_complete=true;
  mem.last_reps=[12,11,10];
  mem.pending_jump={date,kg:110,estimate:142};
  expect(withCoachReferences([item],state,today)[0]?.reference).toBeUndefined();
});
it('una variante avanzada muestra solo la serie principal',()=>{
  const {item,state,mem}=example();
  const advanced={...plan,technique:'drop_set' as const};
  mem.context=JSON.stringify([8,12,3,null,'drop_set']);
  const card=withCoachReferences([{...item,plan:advanced}],state,today)[0]!;
  expect(card.reference?.low).toBe(12);
  expect(card.reference?.high).toBeUndefined();
  expect(html(card)).toContain('solo la serie principal');
});
it('la explicación de una subida cede ante el cansancio y el dolor al actualizar el chequeo',()=>{
  const {item,state}=example(50,sets.map(s=>({...s,reps:12,effort_reported:true})));
  const card=withCoachReferences([item],state,today)[0]!;
  expect(card.prediction.action).toBe('up');
  expect(html(card)).toContain('Te estoy exigiendo');
  expect(html(card)).toContain('marcas recientes');
  expect(html(card,9,45)).toContain('Tu ajuste · 45 kg');
  card.basis={base:card.prediction,lastKg:50,lastReps:12,tech:5,limit:12};
  const adjusted=refreshDaily([card],{pain:2,sleep_h:4,energy:1})[0]!;
  expect(html(adjusted)).toContain('Si hay dolor');
  expect(html(adjusted)).not.toMatch(/exigiendo|marcas recientes/);
  expect(html({...card,done:[{...sets[0]!,pain:3}]})).not.toMatch(/exigiendo|<details/);
});
it('en casa se compara en segundos, permite deshacer y no mezcla otra unidad ni fuerza con kilos',()=>{
  const {item,state}=example();
  const home={unit:'s', mode:'fuerza'} as const;
  const history=[{date,key:'lun',good:true,easy:[],home:{press:{unit:'s' as const,count:8,sets:3,light:false,
    hard:false,pain:false,easy:true,perSide:false,tempo:null}}}];
  state.recentTraining=history;
  const prediction=homePlan(plan,home,'press',today,history,false);
  const card=withCoachReferences([{...item,home,prediction}],state,today)[0]!;
  expect(html(card)).toContain('8 s');
  expect(html(card)).not.toMatch(/kg|teórico|historial de fuerza/);
  expect(html(card,8)).toContain('Mantienes la cantidad anterior');
  expect(withCoachReferences([{...card,home:{...home,unit:'reps'}}],state,today)[0]?.reference).toBeUndefined();
});
it('la gráfica descarta parciales y calibraciones, conserva el historial y mide solo el error de fuerza',()=>{
  const points=[50,51,52,53].map((e1rm,i)=>({date:'2026-12-'+(11+i),e1rm}));
  const series:StrengthSeries={ex_id:'press',name:'Press',points:[...points,{date:'2026-12-17',partial:true,e1rm:70},
    {date,test:true,e1rm:95}],analysis:diagnose(points),projection:[{date:today,e1rm:58}],slope_week:1};
  const shown=comparableSeries(series);
  expect(shown.points).toEqual(points);
  expect(series.points).toHaveLength(6);
  expect(shown.projection).toEqual([]);
  const text=renderToStaticMarkup(createElement(StrengthBrief,{series:shown}));
  expect(text).toContain('+1 kg');
  expect(text).toContain('2 comparaciones');
  expect(text).not.toMatch(/95 kg|70 kg|58 kg|NaN/);
});
