import { expect, it } from 'vitest';
import { zoneCountry } from '../zoneCountry';
import { resolveGreeting } from '../greeting';

it('muestra el país aunque exista una ciudad guardada de la versión anterior', () => {
  for (const label of ['Medellín', 'Bogotá', 'Cali']) {
    expect(resolveGreeting('Dani', { enabled: true, timeZone: 'America/Bogota', label }).zoneLabel).toBe(
      'Colombia',
    );
  }
});
it('agrupa las zonas de un mismo país sin deducirlo del desfase', () => {
  expect(zoneCountry('America/Los_Angeles')).toBe(zoneCountry('America/New_York'));
  expect(zoneCountry('America/Lima')).toBe('Perú');
  expect(zoneCountry('America/Mexico_City')).toBe('México');
  expect(zoneCountry('etc/no_zone')).toBe('local');
});
