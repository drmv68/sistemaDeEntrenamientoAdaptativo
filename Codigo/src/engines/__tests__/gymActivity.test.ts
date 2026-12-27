import { expect, it } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { gymActivity } from '../gymActivity';
import { VolumeMatrixEngine, weeklySets } from '../VolumeMatrixEngine';
import type { SessionLog } from '@/types/contracts';
const today = '2026-12-26';
const id = 'press_inclinado_30';
const set = { ex_id: id, reps: 10, kg: 40, confirmed: true };
function log(obj: object = {}, date = today, week = 2) {
  return { week_num: week, session_date: date, log_obj: { sets: [set], ...obj } } as unknown as SessionLog;
}
function read(logs: SessionLog[]) {
  const matrix = new VolumeMatrixEngine({ exercises: [...CATALOG_BY_ID.values()] });
  const rows = matrix.compute(weeklySets(logs, 2, undefined, true));
  const before = structuredClone(rows);
  gymActivity(rows, logs, CATALOG_BY_ID, 2, today);
  expect(rows).toMatchObject(before);
  return rows;
}
it('muestra la variante usada y agrupa series sin duplicar el volumen ni modificar los registros', () => {
  const logs = [log({ swaps: { otro: id }, sets: [set, { ...set, reps: 7, kg: 45 }] })];
  const saved = structuredClone(logs);
  const rows = read(logs);
  expect(rows.find((r) => r.muscle === 'pecho_sup')).toMatchObject({
    fractional: 2,
    sources: [{ id, sets: 2, reps: 17, kg: 45 }],
  });
  expect(rows.find((r) => r.muscle === 'triceps')).toMatchObject({ fractional: 1, sources: [{ sets: 2 }] });
  expect(logs).toEqual(saved);
});
it('ignora lo pendiente, descartado, sin confirmar y las unidades de casa', () => {
  const rows = read([
    log({ pending_close: true }),
    log({ retroactive: true }),
    log({
      sets: [
        { ...set, confirmed: false },
        { ...set, homeUnit: 's' },
      ],
    }),
  ]);
  expect(rows.every((r) => !r.sources)).toBe(true);
});
it('incluye parciales y correcciones confirmadas una sola vez', () => {
  const rows = read([
    log({ retroactive: true, confirmed: [id], sets: [{ ...set, reps: 6, revision: 2 }] }),
    log({ sets: [{ ...set, late_entry: true }] }),
  ]);
  expect(rows.find((r) => r.muscle === 'pecho_sup')?.sources).toMatchObject([{ sets: 2, reps: 16 }]);
});
it('separa la última actividad de las series actuales y no presume una referencia anterior', () => {
  const rows = read([log({}, '2026-12-18', 1), log({}, '2026-12-17', 1)]);
  const chest = rows.find((r) => r.muscle === 'pecho_sup')!;
  expect(chest.lastWorked).toBe('2026-12-18');
  expect(chest.sources).toBeUndefined();
  expect(chest.previousVolume).toBeUndefined();
});
