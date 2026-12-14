import { vi, describe, it, expect } from 'vitest';
vi.mock('server-only', () => ({}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel, templateWorkbook } from '@/lib/excelPlanParser';
import { dayKeysFor, dayLabelFor, isoWeekday, mondayOfWeek, weekOf } from '@/lib/calendar';

describe('F5 — excelPlanParser', () => {
  it('parsea vacacional_8s.xlsx sin errores', () => {
    const buf = readFileSync(join(process.cwd(), 'data', 'plans', 'vacacional_8s.xlsx'));
    const res = parseAndValidateExcel(buf, CATALOG_BY_ID);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.plan?.id).toBe('vacacional_8s');
    expect(res.plan?.weeks_total).toBe(8);
    expect(res.plan?.plan_obj.deload_weeks).toEqual([4, 8]);
    expect(res.plan?.plan_obj.schedule['1']).toEqual(['lun_am', 'lun_pm']);
    expect(Object.keys(res.plan?.plan_obj.weeks ?? {})).toHaveLength(8);
  });

  it('parsea alta_densidad_16s.xlsx sin errores', () => {
    const buf = readFileSync(join(process.cwd(), 'data', 'plans', 'alta_densidad_16s.xlsx'));
    const res = parseAndValidateExcel(buf, CATALOG_BY_ID);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.plan?.id).toBe('alta_densidad_16s');
    expect(res.plan?.weeks_total).toBe(16);
    expect(res.plan?.plan_obj.deload_weeks).toEqual([4, 8, 12, 16]);
    expect(Object.keys(res.plan?.plan_obj.weeks ?? {})).toHaveLength(16);
  });

  it('parsea gluteo_pierna_8s.xlsx sin errores ni alertas de sobrevolumen', () => {
    const buf = readFileSync(join(process.cwd(), 'data', 'plans', 'gluteo_pierna_8s.xlsx'));
    const res = parseAndValidateExcel(buf, CATALOG_BY_ID);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.plan?.id).toBe('gluteo_pierna_8s');
    expect(res.exercises).toHaveLength(3);
    expect(res.plan?.weeks_total).toBe(8);
  });

  it('genera una plantilla descargable válida de ida y vuelta', () => {
    const buf = templateWorkbook();
    const res = parseAndValidateExcel(buf, CATALOG_BY_ID);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.plan?.id).toBe('ejemplo_4s');
  });

  it('reporta errores claros con hoja, fila y columna si el Excel es inválido', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['clave', 'valor'],
        ['plan_id', 'x'],
      ]),
      'META',
    );
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['ex_id', 'nombre']]), 'EJERCICIOS');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        [
          'semana',
          'dia_turno',
          'orden',
          'ex_id',
          'series',
          'reps_min',
          'reps_max',
          'rir',
          'descanso_seg',
          'tempo',
          'tecnica',
        ],
        ['1', 'lun', 1, 'no_existe', 3, 12, 8, 1, 30, '', 'otra'],
      ]),
      'RUTINA',
    );
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const res = parseAndValidateExcel(buf, CATALOG_BY_ID);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
    expect(res.errors[0]).toHaveProperty('sheet');
    expect(res.errors[0]).toHaveProperty('row');
    expect(res.errors[0]).toHaveProperty('col');
  });
});

describe('F5 — calendar helpers', () => {
  it('calcula día ISO, lunes de semana y número de semana correctamente', () => {
    // 2026-12-14 es lunes
    expect(isoWeekday('2026-12-14')).toBe(1);
    expect(isoWeekday('2026-12-20')).toBe(7);
    expect(mondayOfWeek('2026-12-17')).toBe('2026-12-14');
    expect(weekOf('2026-12-14', '2026-12-14')).toBe(1);
    expect(weekOf('2026-12-14', '2026-12-21')).toBe(2);
  });

  it('aplica day_moves moviendo el turno de un día a otro dentro de la semana', () => {
    const buf = readFileSync(join(process.cwd(), 'data', 'plans', 'vacacional_8s.xlsx'));
    const plan = parseAndValidateExcel(buf, CATALOG_BY_ID).plan!;
    expect(dayKeysFor(plan, '2026-12-14')).toEqual(['lun_am', 'lun_pm']);
    expect(dayKeysFor(plan, '2026-12-20')).toEqual([]);
    // Mover lunes al domingo
    const moves = { '2026-12-14': '2026-12-20' };
    expect(dayKeysFor(plan, '2026-12-14', moves)).toEqual([]);
    expect(dayKeysFor(plan, '2026-12-20', moves)).toEqual(['lun_am', 'lun_pm']);
    expect(dayLabelFor('2026-12-14', 'lun_am')).toBe('Lunes · Mañana');
  });
});

import { storageKey, belongs } from '@/lib/cycle';
import { emptyUserState, type SessionLog } from '@/types/contracts';
it('no mezcla ciclos del mismo plan en la misma fecha', () => {
  expect(storageKey('lun_am', 'b')).not.toBe(storageKey('lun_am', 'a'));
  expect(storageKey('lun_am')).toBe('lun_am');
  const log = { plan_id: 'a', log_obj: { run_id: 'old' } } as SessionLog;
  expect(belongs(log, { ...emptyUserState(), active_plan_id: 'a', run_id: 'new' })).toBe(false);
});
