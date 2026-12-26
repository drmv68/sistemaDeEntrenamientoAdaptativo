import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { poses } from '@/lib/poseLibrary';
import { FamilyMessage } from '@/ui/features/FamilyMessage';
import { PoseGuide } from '@/ui/features/PoseGuide';
import { ExerciseGuide } from '@/ui/features/ExerciseGuide';

vi.mock('@/ui/Account', () => ({ useAccount: () => ({ sex: 'F' }) }));

it('conserva las dos posiciones locales de cada guía sin descargas externas', () => {
  for (const guide of poses) {
    const html = renderToStaticMarkup(createElement(PoseGuide, { guide }));
    expect(html.match(/<svg /g)).toHaveLength(2);
    expect(html).toContain(guide.cue);
    expect(html).not.toMatch(/<img|NaN|undefined|https?:/);
  }
});

it('el saludo familiar no abre otra práctica', () => {
  const html = renderToStaticMarkup(createElement(FamilyMessage, { message: 'Hoy salimos juntos.' }));
  expect(html).toContain('Para ti, papi');
  expect(html).toContain('Hoy salimos juntos.');
  expect(html).not.toContain('<button');
});

it('la ficha presenta un único acceso a la guía y espera al toque para cargarla', () => {
  const html = renderToStaticMarkup(createElement(ExerciseGuide, { name: 'Sentadilla', tip: 'Baja despacio.' }));
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).toContain('¿Cómo lo hago?');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toMatch(/<img|<svg|Baja despacio/);
});
