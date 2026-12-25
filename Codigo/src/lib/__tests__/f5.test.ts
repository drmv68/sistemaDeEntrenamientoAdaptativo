import { vi, describe, it, expect } from 'vitest';
vi.mock('server-only', () => ({}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel, templateWorkbook } from '@/lib/excelPlanParser';
import { optionalAfternoon } from '@/engines/recovery';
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
    expect(res.plan?.plan_obj.optional_turns).toEqual(['jue_pm']);
    expect(res.plan?.plan_obj.weeks['1']?.jue_pm?.length).toBeGreaterThan(0);
  });

  function optionalPlan(list?: string, marker = false, description = 'Segundo turno voluntario') {
    const wb = XLSX.read(readFileSync('data/plans/vacacional_8s.xlsx'), { type: 'buffer' });
    const meta = wb.Sheets.META!;
    meta.B4!.v = description;
    if (marker) meta.B8!.v = String(meta.B8!.v).replace('4:jue_pm', '4:jue_pm?');
    if (list !== undefined) XLSX.utils.sheet_add_aoa(meta, [['turnos_opcionales', list]], { origin: -1 });
    return parseAndValidateExcel(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), CATALOG_BY_ID);
  }
  it('acepta clave o signo sin modificar los identificadores de los registros', () => {
    for (const result of [
      optionalPlan('jue_pm'),
      optionalPlan(undefined, true),
      optionalPlan('jue_pm', true),
    ]) {
      expect(result.errors).toEqual([]);
      const plan = result.plan!;
      expect(plan.plan_obj.schedule['4']).toEqual(['jue_am', 'jue_pm']);
      expect(plan.plan_obj.optional_turns).toEqual(['jue_pm']);
      expect(optionalAfternoon(plan, ['jue_am', 'jue_pm'])).toBe('jue_pm');
      expect(optionalAfternoon(plan, ['lun_am', 'lun_pm'])).toBeUndefined();
    }
  });
  it('respeta una lista vacía aunque el texto diga lo contrario y mantiene el respaldo anterior', () => {
    const text = 'Jueves activo (+PM opcional)';
    expect(optionalAfternoon(optionalPlan('', false, text).plan!, ['jue_am', 'jue_pm'])).toBeUndefined();
    expect(optionalAfternoon(optionalPlan(undefined, false, text).plan!, ['jue_am', 'jue_pm'])).toBe(
      'jue_pm',
    );
  });
  it.each(['dom_pm', 'jue_am'])('rechaza el turno opcional inválido %s en META', (key) => {
    const result = optionalPlan(key);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatchObject({ sheet: 'META', col: 'turnos_opcionales' });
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

import { explainExcel } from '@/lib/excelPlanParser';
it('rechaza una reserva vacía sin confundirla con cero y respeta la fila física', () => {
  const wb = XLSX.read(readFileSync('data/plans/vacacional_8s.xlsx'), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.RUTINA!, { header: 1, defval: '' });
  rows.splice(1, 0, []);
  const parse = (value: unknown) => {
    rows[2]![rows[0]!.indexOf('rir')] = value;
    wb.Sheets.RUTINA = XLSX.utils.aoa_to_sheet(rows);
    return parseAndValidateExcel(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), CATALOG_BY_ID);
  };
  const err = parse('').errors[0]!;
  expect(err).toMatchObject({ row: 3, col: 'rir' });
  expect(explainExcel(err)).toContain('«2»');
  expect(parse(0).ok).toBe(true);
});

it('rechaza hojas sobredimensionadas antes de convertirlas a registros',()=>{
  const wb = XLSX.read(readFileSync('data/plans/vacacional_8s.xlsx'), {type:'buffer'});
  XLSX.utils.sheet_add_aoa(wb.Sheets.RUTINA!,[['extra']],{origin:'A10001'});
  const result = parseAndValidateExcel(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}));
  expect(result.errors[0]).toMatchObject({sheet:'RUTINA',row:10001});
});

it.each(['vacacional_8s','gluteo_pierna_8s','alta_densidad_16s'])(
  'cada ejercicio de %s tiene un músculo principal y el press inclinado activa pecho alto',
  id => {
    const parsed = parseAndValidateExcel(readFileSync('data/plans/'+id+'.xlsx'), CATALOG_BY_ID);
    expect(parsed.ok).toBe(true);
    const catalog = new Map(CATALOG_BY_ID);
    for (const ex of parsed.exercises) catalog.set(ex.id,ex);
    for (const week of Object.values(parsed.plan!.plan_obj.weeks))
      for (const turn of Object.values(week))
        for (const item of turn) {
          const muscles = catalog.get(item.ex_id)?.meta_obj.muscles;
          expect(Object.values(muscles ?? {}),item.ex_id).toContain(1);
          if (item.ex_id === 'press_inclinado_30') expect(muscles?.pecho_sup).toBe(1);
        }
  },
);
