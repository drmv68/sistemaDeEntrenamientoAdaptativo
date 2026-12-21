import { it, expect } from 'vitest';
import type { SessionLog } from '@/types/contracts';
import { cycleChanges, weeklySummary } from '../summary';

const fixture = (date: string, day: string, kg: number, id = 'press') =>
  ({
    plan_id: 'plan',
    session_date: date,
    day_key: day,
    closed_at: date,
    log_obj: { sets: [{ kg, reps: 8, ex_id: id, done_at: date + 'T13:00:00Z' }] },
  }) as SessionLog;
const now = fixture('2026-12-14', 'lun_am', 51.6);
it('compara el turno exacto de hace siete días', () => {
  const old = fixture('2026-12-07', 'lun_am', 50);
  expect(weeklySummary(now, [fixture('2026-12-07', 'lun_pm', 80), old])).toMatchObject({
    matched: 1,
    percent: 3.2,
  });
  expect(weeklySummary(now, [fixture('2026-12-07', 'lun_am', 60)]).percent).toBeLessThan(0);
});
it('omite porcentajes sin base, con otro ejercicio, ciclo o sesión abierta', () => {
  const old = fixture('2026-12-07', 'lun_am', 50);
  for (const other of [
    fixture('2026-12-15', 'lun_am', 50),
    fixture('2026-12-07', 'lun_am', 50, 'remo'),
    { ...old, closed_at: null },
    { ...old, log_obj: { ...old.log_obj, run_id: 'otro' } },
  ]) {
    expect(weeklySummary(now, [other]).percent).toBeNull();
  }
});

it('incluye series largas y omite las que superan el rango de la estimación', () => {
  const previous = fixture('2026-12-07', 'lun_am', 15);
  const current = fixture('2026-12-14', 'lun_am', 15);
  previous.log_obj.sets[0]!.reps = 14;
  current.log_obj.sets[0]!.reps = 18;
  expect(weeklySummary(current, [previous]).percent).toBeGreaterThan(0);
  current.log_obj.sets[0]!.reps = 31;
  expect(weeklySummary(current, [previous]).percent).toBeNull();
});

it('elige el último turno aunque se haya movido y usa la mediana',()=>{
  const prior = fixture('2026-12-06','lun_am',50);
  const current = fixture('2026-12-14','lun_am',55);
  for(const [id,kg] of [['remo',50],['curl',200]] as const) {
    prior.log_obj.sets.push(...fixture('2026-12-06','lun_am',50,id).log_obj.sets);
    current.log_obj.sets.push(...fixture('2026-12-14','lun_am',kg,id).log_obj.sets);
  }
  expect(weeklySummary(current,[fixture('2026-12-01','lun_am',80),prior]))
    .toMatchObject({percent:10,matched:3,reference:'2026-12-06'});
});

it('resume fechas distintas en orden y omite descargas al cerrar el ciclo',()=>{
  const light=fixture('2026-12-21','lun_am',30);
  light.log_obj.deload=true;
  expect(cycleChanges([light,now,fixture('2026-12-07','lun_am',50)])).toEqual({press:3.2});
});
