import { it, expect } from 'vitest';
import { cardiacInsights, recoveryWindows } from '../cardio';
import { AdaptiveEngine } from '../AdaptiveEngine';
import { rebuildExerciseMemory, validateTrainingEvidence } from '../evidence';
import type { SetLog, SessionLog } from '@/types/contracts';

function sample(day: number, drop: number) {
  const date = '2026-12-' + String(day).padStart(2, '0');
  const set: SetLog = {
    id: 'set' + day,
    ex_id: 'press',
    set_idx: 1,
    kg: 60,
    reps: 8,
    pain: 0,
    tech: 4,
    rir: 2,
    confirmed: true,
    done_at: date + 'T14:00:00Z',
    recovery: { end: 150, s60: 150 - drop },
  };
  return {
    id: String(day),
    user_id: 'test',
    plan_id: 'x',
    session_date: date,
    day_key: 'am',
    week_num: 1,
    status: 'solid',
    closed_at: date + 'T15:00:00Z',
    log_obj: { sets: [set], swaps: {}, checkin: { sleep_h: 7, energy: 4, pain: 0 } },
  } satisfies SessionLog;
}
it('filtra ventanas incompletas y anómalas sin inventar datos', () => {
  const window = (sec: number, bpm: number) => [-2, -1, 0].map((d) => ({ at: (sec + d) * 1000, bpm }));
  expect(recoveryWindows(0, window(0, 160))).toBeUndefined();
  expect(
    recoveryWindows(0, [...window(0, 160), ...window(30, 146), ...window(60, 141), ...window(90, 130)]),
  ).toEqual({ end: 160, s30: 146, s60: 141, s90: 130 });
  expect(
    recoveryWindows(0, [...window(0, 160), ...window(60, 130), { at: 61000, bpm: 220 }]),
  ).toBeUndefined();
});
it('compara días distintos, excluye descargas y cargas diferentes y exige dos cambios sucesivos', () => {
  const logs: SessionLog[] = [sample(1, 30), sample(2, 29), sample(3, 31), sample(4, 16), sample(5, 17)];
  expect(cardiacInsights(logs)).toMatchObject({ baseline: 30, days: 5, slower: true });
  logs[4]!.log_obj.sets[0]!.kg = 46;
  expect(cardiacInsights(logs)?.slower).toBe(false);
  logs[4]!.log_obj.deload = true;
  expect(cardiacInsights(logs)?.days).toBe(4);
});
it('el pulso no mueve los kg y la reconstrucción no modifica el historial original', () => {
  const log = sample(1, 30),
    s = log.log_obj.sets[0]!;
  const engine = new AdaptiveEngine({ today: log.session_date });
  const current = engine.updateMemory(undefined, [s])!;
  const original = structuredClone({ log, current });
  expect(validateTrainingEvidence({ ...s, source: 'watch_import', confirmed: undefined })).toBe(false);
  expect(engine.updateMemory(undefined, [{ ...s, confirmed: false }])).toBeUndefined();
  expect(engine.updateMemory(undefined, [{ ...s, recovery: undefined }])).toEqual(current);
  expect(rebuildExerciseMemory('press', current, [log], engine).skipped).toEqual(['1']);
  expect({ log, current }).toEqual(original);
  engine.dispose();
});
