import { describe, it, expect, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import * as XLSX from 'xlsx';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel, templateWorkbook } from '../excelPlanParser';
import { attendance } from '@/engines/adherence';
import { emptyUserState } from '@/types/contracts';

function parse(change: (wb: XLSX.WorkBook) => void) {
  const wb = XLSX.read(templateWorkbook(true), { type: 'buffer' });
  change(wb);
  return parseAndValidateExcel(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), CATALOG_BY_ID);
}
describe('Plantilla corporal', () => {
  it('ida y vuelta con unidad de tiempo, niveles y sábado opcional sin exigir asistencia', () => {
    const { plan, errors, exercises } = parse(() => {});
    expect(errors).toEqual([]);
    expect(plan!.plan_obj.optional_turns).toEqual(['sab_am']);
    expect(
      attendance(plan, { ...emptyUserState(), plan_start_date: '2026-12-14' }, [], '2026-12-20').scheduled,
    ).toBe(1);
    expect(exercises[0]).toMatchObject({
      step_kg: 0,
      base_ratio: 0,
      meta_obj: {
        home: { level: 1, unit: 'reps', harder: 'casa_libre' },
        substitutes: ['casa_libre'],
      },
    });
    expect(exercises[2]?.meta_obj.home).toMatchObject({ unit: 's', mode: 'pilates' });
  });
  it.each([
    ['D2', 2.5, 'salto_kg'],
    ['M2', 'kg', 'unidad'],
    ['P2', 3, 'progresion_id'],
    ['Q2', 'inexistente', 'progresion_id'],
    ['O2', 'flexion', 'progresion_id'],
    ['S2', 'SI', 'progresion_id'],
    ['U2', 'bici', 'modalidad'],
    ['A2', 'cardio_zona2', 'ex_id'],
  ] as const)('indica la columna del error en %s', (cell, value, col) => {
    const res = parse((wb) => {
      XLSX.utils.sheet_add_aoa(wb.Sheets.EJERCICIOS!, [[value]], { origin: cell });
    });
    expect(res.ok).toBe(false);
    expect(res.errors).toContainEqual(expect.objectContaining({ sheet: 'EJERCICIOS', row: 2, col }));
  });
  it('no convierte un ejercicio de pesas del catálogo en movimiento corporal', () => {
    const res = parse((wb) => {
      wb.Sheets.RUTINA!.D2!.v = CATALOG_BY_ID.keys().next().value!;
    });
    expect(res.errors).toContainEqual(expect.objectContaining({ sheet: 'RUTINA', col: 'ex_id' }));
  });
  it('hereda el modo del plan y admite unidades escritas en español', () => {
    const res = parse((wb) => {
      delete wb.Sheets.EJERCICIOS!.L4;
      wb.Sheets.EJERCICIOS!.M4!.v = 'segundos';
    });
    expect(res.errors).toEqual([]);
    expect(res.exercises[2]?.meta_obj.home?.unit).toBe('s');
  });
});
