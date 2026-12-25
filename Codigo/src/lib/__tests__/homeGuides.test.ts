import {createElement} from 'react';
import { expect, it, vi } from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import HomeGuides from '@/ui/features/HomeGuides';
vi.mock('@/ui/Account',()=>({useAccount:()=>({sex:'F'})}));

it('las guías de la categoría activa en casa se dibujan localmente sin descargar imágenes externas',()=>{
  const html=renderToStaticMarkup(createElement(HomeGuides,{date:'2026-12-24'}));
  expect(html.match(/<svg /g)).toHaveLength(6);
  expect(html).not.toMatch(/<img|NaN|undefined|https?:/);
  expect(html).toContain('Perro boca abajo');
});
