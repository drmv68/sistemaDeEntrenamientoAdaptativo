import { it, expect } from 'vitest';
import { calendarLink } from '@/lib/googleCalendar';
it('separa los turnos de Bogotá sin exponer información personal', () => {
  const url = new URL(calendarLink('2026-12-14', { label: 'Lunes', key: 'lun_pm', exercises: ['Remo'] }));
  expect(url.searchParams.get('dates')).toBe('20261214T170000/20261214T180000');
  expect(url.searchParams.get('ctz')).toBe('America/Bogota');
  expect(url.searchParams.get('details')).toBe('Remo');
});
