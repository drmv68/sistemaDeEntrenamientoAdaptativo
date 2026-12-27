import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Practice, { explainExample } from './Practice';

function render(context: Partial<Parameters<typeof Practice>[0]> = {}) {
  const exit = vi.fn();
  const html = renderToStaticMarkup(createElement(Practice, { manual: false, exit, ...context }));
  expect(exit).not.toHaveBeenCalled();
  return html;
}

it('permite entender el registro antes de elegir un plan real', () => {
  const html = render({ plan: false });
  expect(html).toContain('Expandir para seleccionar plan');
  expect(html).toContain('Ver planes');
  expect(html).toContain('No se guarda');
  expect(html).toContain('Restar una repetición');
  expect(html).toContain('Terminar sesión');
  expect(html).toContain('Calibrar fuerza');
  expect(html).toContain('Ver mis máximos estimados');
  expect(html).toContain('¿Cómo lo hago?');
  expect(html).toContain('<svg');
});
it('no propone reiniciar el plan y permite repetir sin redirigir', () => {
  expect(render({ plan: true })).toContain('Ver mi día');
  const html = render({ plan: true, manual: true, home: true, goal: 'balance' });
  expect(html).toContain('Equilibrio y salud');
  expect(html).toContain('En casa');
  expect(html).not.toContain('Calibrar fuerza');
  expect(html).toContain('Volver a la app');
  expect(html).not.toContain('Expandir para seleccionar plan');
});
it.each([
  [7, 'por debajo'], [8, 'dentro del rango'], [9, 'dentro del rango'],
  [10, 'Llegaste al tope'], [11, 'Superaste la propuesta'],
] as const)('explica el resultado de %i repeticiones sin generar una carga', (n, message) => {
  expect(explainExample(n)).toContain(message);
  expect(explainExample(n)).not.toContain('kg');
});

it.each([true, false])('el tutorial conserva la demostración sin enviar a práctica libre (casa %s)', home => {
  const html = render({ home, plan: true });
  expect(html).toContain('¿Cómo lo hago?');
  expect(html).not.toContain('Practicar en casa');
  expect(html).not.toContain('marcas de práctica');
});
