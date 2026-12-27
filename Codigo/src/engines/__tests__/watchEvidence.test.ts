import { it, expect } from 'vitest';
import { AdaptiveEngine } from '../AdaptiveEngine';
import { EffortInferenceEngine } from '../EffortInferenceEngine';
import { ratings, validateTrainingEvidence, validPain, validTech } from '../evidence';
import { GOAL_PROFILES } from '@/config/constants';
import { dailyAdjustment } from '../daily';
import { roomForExtra } from '../streak';
import type { SetLog, PlanItem } from '@/types/contracts';

const date = '2026-12-14';
const plan: PlanItem = {
  ex_id: 'press',
  sets: 3,
  order: 1,
  rep_min: 8,
  rep_max: 12,
  technique: 'normal',
  rest_s: 90,
  tempo: null,
  rir: 2,
};
const series: SetLog[] = [1, 2, 3].map((i) => ({
  id: String(i),
  set_idx: i,
  ex_id: plan.ex_id,
  kg: 40,
  reps: 12,
  done_at: date + 'T15:00:00Z',
  pain: null,
  tech: null,
  rir: 2,
  effort_reported: false,
  confirmed: true,
  source: 'watch',
  confidence_level: 'watch_confirmed',
}));
const engine = new AdaptiveEngine({ today: date });
const mem = engine.updateMemory(undefined, series, date, 3, 'normal', plan)!;
const ctx = { is_deload: false, step_kg: 2.5, substitutes: [] };
it('aprende cargas sin atribuir técnica ni dolor a la persona', () => {
  expect(mem).toMatchObject({
    last_kg: 40,
    last_pain: null,
    last_tech: null,
    last_complete: true,
    stagnant_sessions: 0,
  });
  expect(mem.samples).toHaveLength(1);
  expect(mem.ceiling).toBeUndefined();
  expect(engine.predict(plan, mem, 40, ctx).action).toBe('hold');
  expect(engine.predict(plan, { ...mem, last_tech: 5 }, 40, ctx).action).toBe('hold');
  expect(engine.predict(plan, { ...mem, last_pain: 0 }, 40, ctx).action).toBe('hold');
});
it('rechaza valores coercibles y no finitos sin descartar un cero de dolor explícito', () => {
  for (const value of [null, undefined, '0', false, NaN, Infinity, 1.5]) {
    expect(validPain(value)).toBe(false);
    expect(validTech(value)).toBe(false);
  }
  expect(validPain(0)).toBe(true);
  expect(validTech(0)).toBe(false);
});
it('una serie sin respuesta impide acreditar la sesión completa como limpia', () => {
  const rated = { ...series[0]!, tech: 5 as const, pain: 0 as const };
  expect(ratings([rated, series[1]!])).toEqual({ maxPain: null, minTech: null });
  expect(ratings([rated])).toEqual({ maxPain: 0, minTech: 5 });
  expect(ratings([{ ...rated, source: 'watch_import', tech: 4, confidence_level: undefined }])).toEqual({
    maxPain: null,
    minTech: null,
  });
});
it('una alerta explícita prevalece sobre mediciones incompletas', () => {
  const result = engine.updateMemory(
    undefined,
    [...series.slice(0, 2), { ...series[2]!, tech: 2, pain: 3 }],
    date,
    3,
  )!;
  expect(result).toMatchObject({ last_tech: 2, last_pain: 3 });
  expect(engine.predict(plan, result, 40, ctx).action).toBe('cut_pain');
});
it('el esfuerzo incompleto no activa cambios por buena técnica ni recortes ficticios', () => {
  const effort = new EffortInferenceEngine();
  for (const goal of ['strength', 'cut', 'muscle'] as const)
    expect(
      effort.adaptOverride({
        goal,
        date,
        baseItem: plan,
        effectiveItem: plan,
        memory: { ...mem, stagnant_sessions: 5 },
        sets: series,
        checkin: goal === 'cut' ? { energy: 1, pain: 0, sleep_h: 5 } : undefined,
      }),
    ).toBeUndefined();
  expect(Object.values(GOAL_PROFILES).every((p) => !p.allow_volume_boost)).toBe(true);
});
it('una buena racha no inventa técnica al ajustar la sesión del día', () => {
  const base = { ...engine.predict(plan, mem, 40, ctx), action: 'reps_up' as const, reps: 10 };
  expect(
    dailyAdjustment(
      { base, tech: null, lastKg: 40, limit: 12, extraRep: true },
      { energy: 5, pain: 0, sleep_h: 9 },
    ),
  ).toEqual(base);
  expect(roomForExtra({ ...mem, last_reps: [9, 9, 9], last_rir: 4 }, base, date)).toBe(false);
});
it('ni el objetivo sugerido ni la serie sin confirmar son evidencia', () => {
  for (const bad of [
    { confirmed: undefined },
    { confirmed: false },
    { confidence_level: 'estimated' as const },
    { kg: Infinity },
  ]) {
    expect(validateTrainingEvidence({ ...series[0]!, ...bad })).toBe(false);
  }
});

it('un registro del reloj V1 no resucita su evaluación predeterminada al reenviarse', async () => {
  const { resolveSyncConflict } = await import('../WatchSyncEngine');
  const previous = { ...series[0]!, pain: 0 as const, tech: 4 as const, confidence_level: undefined };
  expect(resolveSyncConflict(previous, series[0]!)).toBe('replay');
  expect(resolveSyncConflict({ ...previous, pain: 3 }, series[0]!)).toBe('conflict');
});

it('V2 permite solo un salto tras dos sesiones confirmadas sin añadir series', () => {
  const again = engine.updateMemory(mem, series, '2026-12-21', 3, 'normal', plan)!;
  expect(engine.predict(plan, again, 40, ctx)).toMatchObject({ action: 'up', kg: 42.5, sets: 3 });
  expect(again).toMatchObject({ last_pain: null, last_tech: null, stagnant_sessions: 0 });
});
it('V2 no acredita un día duplicado, carga variable, series incompletas o dolor', () => {
  for (const [day, sets] of [
    [date, series],
    ['2026-12-21', series.slice(1)],
    ['2026-12-21', series.map((s, i) => (i ? s : { ...s, kg: 35 }))],
    ['2026-12-21', series.map((s) => ({ ...s, pain: 2 as const }))],
    ['2026-12-21', series.map((s) => ({ ...s, confirmed: false }))],
  ] as const) {
    const again = engine.updateMemory(mem, sets, day, 3, 'normal', plan)!;
    expect(engine.predict(plan, again, 40, ctx).action).not.toBe('up');
  }
});

const web: SetLog[] = series.map(s => ({
  ...s, source: 'web', confidence_level: undefined, ratings_explicit: true,
}));
it('separa el 0/4 histórico de una valoración explícita en web', () => {
  const old = { ...web[0]!, pain: 0 as const, tech: 4 as const, ratings_explicit: undefined };
  expect(ratings([old])).toEqual({ maxPain: null, minTech: null });
  expect(ratings([{ ...old, ratings_explicit: true }])).toEqual({ maxPain: 0, minTech: 4 });
});
it.each(['web','watch'] as const)('la web progresa tras dos sesiones comparables con %s', source => {
  const one = engine.updateMemory(undefined, web, date, 3, 'normal', plan)!;
  expect(engine.predict(plan, one, 40, ctx).action).not.toBe('up');
  const two = engine.updateMemory(one, source === 'web' ? web : series, '2026-12-15', 3, 'normal', plan)!;
  expect(engine.predict(plan, two, 40, ctx)).toMatchObject({ action: 'up', sets: 3 });
});
it.each([2,3] as const)('dolor %i protege dos sesiones y un día parcial no consume la pausa', pain => {
  const hurt = engine.updateMemory(undefined, web.map(s => ({ ...s, pain })), date, 3, 'normal', plan)!;
  expect(hurt.pain_guard).toBe(2);
  const partial = engine.updateMemory(hurt, web.slice(0,1), '2026-12-15', 3, 'normal', plan)!;
  expect(partial.pain_guard).toBe(2);
  const one = engine.updateMemory(partial, series, '2026-12-16', 3, 'normal', plan)!;
  expect(one).toMatchObject({ pain_guard: 1, last_pain: null });
  expect(engine.predict(plan, one, 40, ctx).action).toBe('hold');
  expect(engine.updateMemory(one, web, '2026-12-16', 3, 'normal', plan)?.pain_guard).toBe(1);
  expect(engine.updateMemory(one, web, '2026-12-17', 3, 'normal', plan)?.pain_guard).toBe(0);
});
it('una corrección explícita de 0/4 web sustituye el valor automático antiguo', async () => {
  const { resolveSyncConflict } = await import('../WatchSyncEngine');
  const old = { ...web[0]!, pain: 0 as const, tech: 4 as const, ratings_explicit: undefined };
  const corrected = { ...old, revision: 0, ratings_explicit: true };
  expect(resolveSyncConflict(old, corrected)).toBe('update');
  expect(resolveSyncConflict(corrected, corrected)).toBe('replay');
});

it('un turno parcial conserva el nivel, registra trabajo y no crea caída', () => {
  const partial = engine.updateMemory(mem, [{...series[0]!, reps:8}], '2026-12-15', 3, 'normal', plan)!;
  expect(partial).toMatchObject({ewma:mem.ewma,last_complete:false,drops_in_row:0});
  expect(partial.samples.at(-1)?.partial).toBe(true);
  expect(partial.shadow).toEqual(mem.shadow);
});
it('un rango nuevo utiliza la referencia recalculada sin heredar una subida', () => {
  const next = engine.predict({...plan,rep_min:15,rep_max:20},mem,37.5,ctx);
  expect(next).toMatchObject({action:'hold',kg:37.5,reps:15});
});
it('dos turnos no otorgan dos días de evidencia con técnica explícita', () => {
  const rated = web.map(s => ({...s,pain:0 as const,tech:5 as const}));
  const a = engine.updateMemory(undefined,rated,date,3,'normal',plan);
  const b = engine.updateMemory(a,rated,date,3,'normal',plan)!;
  expect(b.ceiling?.count).toBe(1);
  expect(b.samples).toHaveLength(2);
});

it.each([[10,2.5,10,13],[20,5,20,13],[50,2.5,52.5,8]])(
  'evalúa capacidad y salto relativo de %i kg con paso de %i', (weight,step_kg,kg,reps)=>{
    const rated = web.map(s => ({...s,kg:weight,pain:0 as const,tech:5 as const}));
    const memory = engine.updateMemory(undefined,rated,date,3,'normal',plan)!;
    expect(engine.predict(plan,memory,weight,{...ctx,step_kg})).toMatchObject({kg,reps,sets:3});
  });
it('el reloj tampoco fuerza un salto desproporcionado con dos fechas',()=>{
  const rows=series.map(s=>({...s,kg:10}));
  const first=engine.updateMemory(undefined,rows,'2026-12-13',3,'normal',plan);
  const second=engine.updateMemory(first,rows,date,3,'normal',plan);
  expect(engine.predict(plan,second,10,ctx).kg).toBe(10);
});
it('aprende de superar el objetivo en todas las series y deja de acelerar al cumplirlo',()=>{
  const rows=web.map(s=>({...s,reps:10,pain:0 as const,tech:5 as const,effort_reported:true}));
  const first=engine.updateMemory(undefined,rows,'2026-12-13',3,'normal',plan,40,8)!;
  expect(engine.predict(plan,first,40,ctx).reps).toBe(12);
  const second=engine.updateMemory(first,rows,date,3,'normal',plan,40,10)!;
  expect(engine.predict(plan,second,40,ctx).reps).toBe(11);
});
it('sin valoraciones pide dos días de margen observado, sin asumir dolor cero',()=>{
  const rows=series.map(s=>({...s,reps:10}));
  const first=engine.updateMemory(undefined,rows,'2026-12-13',3,'normal',plan,40,9)!;
  expect(engine.predict(plan,first,40,ctx).reps).toBe(11);
  const second=engine.updateMemory(first,rows,date,3,'normal',plan,40,9)!;
  expect(second.last_pain).toBeNull();
  expect(engine.predict(plan,second,40,ctx).reps).toBe(12);
});
