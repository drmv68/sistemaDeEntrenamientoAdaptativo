import { expect, it } from 'vitest';
import { ReadinessEngine } from '../ReadinessEngine';

const engine = new ReadinessEngine();
const checkin = { sleep_h: 7, energy: 3, pain: 0 } as const;
const record = { session_e1rm: 150, ewma_prev: 80, sd: 1 };
it('sin chequeo un récord no inventa recuperación', () => {
  expect(engine.compute({checkin, reported:false, perf:[record]}).status).toBe('solid');
});
it('un récord aislado no tapa dos retrocesos', () => {
  const drop = {...record, session_e1rm: 75};
  expect(engine.compute({checkin, perf:[record,drop,drop]}).status).toBe('solid');
});
it('el rendimiento no anula el dolor declarado', () => {
  expect(engine.compute({checkin:{sleep_h:8,energy:5,pain:2}, perf:[record]}).status).not.toBe('fire');
});
