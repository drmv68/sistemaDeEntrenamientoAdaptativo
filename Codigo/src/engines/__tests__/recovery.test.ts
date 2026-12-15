import { expect, it } from 'vitest';
import { fatigueSignals } from '../fatigue';
import { trainedMuscles, warmup, recoveryLight, optionalAfternoon } from '../recovery';
import type { Plan, SessionLog, SetLog } from '@/types/contracts';

it('redondea al equipo sin duplicados, sin superar la carga ni añadir series', () => {
  expect(warmup(52.5, 2.5).map((w) => w.load)).toEqual([20, 32.5, 42.5]);
  expect(warmup(10, 5).map((w) => w.load)).toEqual([5]);
  expect(warmup(0, 2.5)).toEqual([]);
});
it('aplica los tres límites incluyendo el caso de igualdad y omite datos ausentes', () => {
  const input = { sleep_h: 7, energy: 4 as const, pain: 1 as const };
  expect(recoveryLight(input)?.color).toBe('green');
  expect(recoveryLight({ ...input, sleep_h: 6.5 })?.color).toBe('amber');
  expect(recoveryLight({ ...input, energy: 3 })?.color).toBe('amber');
  expect(recoveryLight({ ...input, pain: 2 })?.color).toBe('red');
  expect(recoveryLight()).toBeNull();
});
it('diferencia el doble obligatorio y opcional', () => {
  const plan = {
    plan_obj: { description: 'Lunes doble (Empuje AM, Pierna PM) y Jueves activo (+PM opcional).' },
  } as Plan;
  expect(optionalAfternoon(plan, ['lun_am', 'lun_pm'])).toBeUndefined();
  expect(optionalAfternoon(plan, ['jue_am', 'jue_pm'])).toBe('jue_pm');
});
function log(week: number, last: number, first = 100) {
  const date = '2026-12-0' + week;
  const sets = ['a', 'b', 'c', 'd', 'cardio_zona2']
    .map((ex_id, i) => ({ ex_id, kg: i < 2 ? first : last, reps: 8, done_at: date + 'T12:0' + i + ':00Z' }))
    .reverse();
  return {
    week_num: week,
    session_date: date,
    day_key: 'jue_pm',
    plan_id: 'p',
    closed_at: date,
    log_obj: { sets, run_id: '1' },
  } as SessionLog;
}
it('compara cada ejercicio consigo mismo por orden real y no modifica registros', () => {
  const logs = [log(3, 81), log(1, 100), log(2, 90)];
  const copy = structuredClone(logs);
  expect(fatigueSignals(logs, [])).toMatchObject([{ early: 0, late: -10, previous: -10 }]);
  expect(logs).toEqual(copy);
});
it('evita alertas por umbral exacto, bajada global, una sola caída o descarga', () => {
  const records = [log(1, 100), log(2, 90), log(3, 81)];
  expect(fatigueSignals(records, [2])).toEqual([]);
  expect(fatigueSignals(records.slice(1), [])).toEqual([]);
  expect(fatigueSignals([log(1, 100), log(2, 95), log(3, 81)], [])).toEqual([]);
  expect(fatigueSignals([log(1, 100), log(2, 90, 90), log(3, 81, 81)], [])).toEqual([]);
  records[1]!.log_obj.deload = true;
  expect(fatigueSignals(records, [])).toEqual([]);
});
it('no mezcla ciclos, ejercicios sustituidos, turnos ni cierres incompletos', () => {
  for (const change of [
    (m: SessionLog) => (m.log_obj.run_id = '2'),
    (m: SessionLog) => (m.day_key = 'jue_am'),
    (m: SessionLog) => (m.log_obj.pending_close = true),
    (m: SessionLog) => (m.log_obj.sets[1]!.ex_id = 'nuevo'),
    (m: SessionLog) => m.log_obj.sets.pop(),
  ]) {
    const middle = log(2, 90);
    change(middle);
    expect(fatigueSignals([log(1, 100), middle, log(3, 81)], [])).toEqual([]);
  }
});

it('una serie oculta la rampa del mismo músculo hasta deshacerla o cambiar de turno', () => {
  const first = { chip: 'dorsal' as const, done: [{ id: 'uno' } as SetLog] };
  const second = { chip: 'dorsal' as const, done: [] };
  const different = { chip: 'espalda_media' as const, done: [] };
  const active = trainedMuscles([first, second, different]);
  expect(active.has(second.chip)).toBe(true);
  expect(active.has(different.chip)).toBe(false);
  expect(trainedMuscles([second]).size).toBe(0);
  first.done.pop();
  expect(trainedMuscles([first, second, different]).size).toBe(0);
});
