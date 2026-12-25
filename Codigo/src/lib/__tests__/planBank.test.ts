import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import PlanesPage from '@/app/(main)/planes/page';

const plans = vi.hoisted(() => [
  { id:'b', title:'Plan opcional', active:false, weeks_total:6 },
  { id:'a', title:'Plan en curso', active:true, weeks_total:8, current_week:3 },
]);
vi.mock('@/ui/hooks/useApi', () => ({
  useApi: (path:string) => ({data:path === '/api/plans' ? plans : []}),
}));
vi.mock('@/ui/features/GoalPickerSheet',()=>({GoalPickerSheet:()=>null}));
vi.mock('@/ui/features/HomeEntry',()=>({HomeEntry:()=>null}));
it('muestra el activo antes del selector y deja los otros planes sin montar',()=>{
  const html=renderToStaticMarkup(createElement(PlanesPage));
  expect(html).toContain('Plan en curso');
  expect(html).toContain('Semana 3');
  expect(html).toContain('Expandir para seleccionar plan');
  expect(html.indexOf('Plan en curso')).toBeLessThan(html.indexOf('Expandir para seleccionar plan'));
  expect(html).toContain('aria-expanded="false" aria-controls="opciones-plan"');
  expect(html).not.toContain('Plan opcional');
});
it('permite abrir el banco sin tener todavía un plan',()=>{
  const active=plans.pop()!;
  try {
    const html=renderToStaticMarkup(createElement(PlanesPage));
    expect(html).toContain('Expandir para seleccionar plan');
    expect(html).not.toContain('Plan opcional');
  } finally { plans.push(active); }
});
