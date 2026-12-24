import {createElement} from 'react';
import { expect, it, vi } from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import HomeGuides from '@/ui/features/HomeGuides';
vi.mock('@/ui/Account',()=>({useAccount:()=>({sex:'F'})}));

it('las nueve guías en casa se dibujan localmente sin descargar imágenes externas',()=>{
  const html=renderToStaticMarkup(createElement(HomeGuides));
  expect(html.match(/<svg /g)).toHaveLength(18);
  expect(html).not.toMatch(/<img|NaN|undefined|https?:/);
  expect(html).toContain('Toques de punta');
});
