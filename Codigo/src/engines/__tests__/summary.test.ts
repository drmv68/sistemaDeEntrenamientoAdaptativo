import { it, expect } from 'vitest';
import type { SessionLog } from '@/types/contracts';
import { weeklySummary } from '../summary';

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
    fixture('2026-12-06', 'lun_am', 50),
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
