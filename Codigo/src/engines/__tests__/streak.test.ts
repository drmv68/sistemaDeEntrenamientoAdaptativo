import { expect, it } from 'vitest';
import { dailyAdjustment } from '../daily';
import { recordTurn, strongRun, turnEvidence } from '../streak';
import type { SessionItemDTO } from '@/types/contracts';
const history = [8, 9, 11, 13].map((d) => ({
  date: '2026-12-' + String(d).padStart(2, '0'),
  key: 'am',
  good: true,
  easy: d === 8 ? ['remo'] : [],
}));
const today = '2026-12-15';
it('exige cuatro días entrenados recientes, permite descansos y cuenta el doble turno solo una vez', () => {
  expect(strongRun(history, today).get('remo')).toBe('2026-12-08');
  expect(strongRun(recordTurn(history.slice(0, 3), { ...history[2]!, key: 'pm' }), today).size).toBe(0);
  expect(strongRun(history, '2026-12-21').size).toBe(0);
  expect(strongRun(history, history[3]!.date).size).toBe(0);
  expect(strongRun([...history, { ...history[3]!, date: today, good: false }], today).size).toBe(0);
  expect(strongRun([...history, { ...history[3]!, date: '2026-12-14' }], today).size).toBe(1);
});
it('una corrección puede invalidar el día sin duplicarlo', () => {
  const edited = recordTurn(history, { ...history[1]!, good: false });
  expect(edited.length).toBe(4);
  expect(strongRun(edited, today).size).toBe(0);
  expect(strongRun(recordTurn(edited, history[1]!), today).size).toBe(1);
});
const base = { action: 'reps_up' as const, kg: 30, reps: 10, sets: 2, rir: 2, reason_simple: '' };
const set = { kg: 30, reps: 11, pain: 0, tech: 4 };
const item = {
  ex_id: 'remo',
  prediction: base,
  plan: { technique: 'normal', rep_min: 8 },
  done: [set, set],
} as SessionItemDTO;
it('separa rendimiento observado de aceptar el valor sugerido y excluye sesiones parciales', () => {
  expect(turnEvidence([item], true).easy).toEqual(['remo']);
  expect(turnEvidence([item], false).good).toBe(false);
  expect(turnEvidence([{ ...item, done: item.done.slice(0, 1) }], true).good).toBe(false);
  expect(turnEvidence([{ ...item, done: item.done.map((s) => ({ ...s, reps: 10 })) }], true).easy).toEqual(
    [],
  );
  expect(turnEvidence([{ ...item, done: item.done.map((s) => ({ ...s, pain: 1 })) }], true).good).toBe(false);
});
it('solo añade una repetición al objetivo normal y respeta el máximo, el peso y el chequeo', () => {
  const b = { base, extraRep: true, lastKg: 30, tech: 4, limit: 12 };
  const fire = { sleep_h: 8, pain: 0, energy: 5 } as const;
  expect(dailyAdjustment(b, fire)).toMatchObject({ reps: 11, kg: 30, sets: 2 });
  expect(dailyAdjustment({ ...b, limit: 10 }, fire).reps).toBe(10);
  expect(dailyAdjustment(b)).toEqual(base);
  expect(dailyAdjustment(b, { ...fire, pain: 1 })).toEqual(base);
  expect(dailyAdjustment({ ...b, extraRep: false }, fire).reps).toBe(10);
  expect(dailyAdjustment({ ...b, base: { ...base, action: 'up' } }, fire).reps).toBe(10);
});
