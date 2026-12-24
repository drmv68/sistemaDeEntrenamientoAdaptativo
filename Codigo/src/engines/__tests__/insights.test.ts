import { expect, it } from 'vitest';
import { diagnose, trainingInsights } from '../insights';
it('sin historial no presenta precisión ni adherencia ficticia', () => {
  expect(diagnose([]).mae).toBeNull();
  expect(trainingInsights([], 0).adherence).toBeNull();
});
it('compara pronósticos sin introducir el resultado en su propio entrenamiento', () => {
  const samples = [60, 60, 60, 64].map((e1rm, i) => ({ date: '2026-01-0' + (i + 1), e1rm }));
  expect(diagnose(samples).mae).toBe(2);
  expect(diagnose(samples.map((x) => ({ ...x, e1rm: 60 }))).stable).toBe(true);
});

it('separa error absoluto y sesgo sin contar dos veces el mismo día', () => {
  const points = [50,52,54,56].map((e1rm,i)=>({date:'2026-12-0'+(i+1),e1rm}));
  expect(diagnose([...points,...points])).toMatchObject({count:4,comparisons:2,mae:2,bias:-2});
  expect(diagnose(points.slice(0,3)).bias).toBeNull();
});
