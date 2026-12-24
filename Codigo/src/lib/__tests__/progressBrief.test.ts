import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {StrengthBrief,ProgressBrief} from '@/ui/features/ProgressBrief';
import {diagnose} from '@/engines/insights';
import type {StrengthSeries,ProgressDTO} from '@/types/contracts';

const points=[50,51,52,53].map((e1rm,i)=>({date:'2026-12-'+(1+i*7).toString().padStart(2,'0'),e1rm}));
const series:StrengthSeries={name:'Press',ex_id:'press',points,projection:[],slope_week:1,analysis:diagnose(points)};
it('informa del cambio real y reserva el intervalo para el detalle',()=>{
  const html=renderToStaticMarkup(createElement(StrengthBrief,{series}));
  expect(html).toContain('+1 kg');
  expect(html).toContain('80 %');
  expect(series.analysis?.interval).toMatchObject({n:4,slope:1});
  expect(html.match(/<details/g)).toHaveLength(2);
});
it('explica cuándo espera confirmación y no confunde la primera marca con avance',()=>{
  const html=renderToStaticMarkup(createElement(StrengthBrief,{series:{...series,points:points.slice(0,1),pending:true,analysis:diagnose(points.slice(0,1))}}));
  expect(html).toContain('primera referencia');
  expect(html).toContain('confirmar el cambio');
  expect(html).not.toContain('80 %');
});
it('una cuenta sin turnos programados no muestra un porcentaje de cumplimiento falso',()=>{
  const progress={review:{scheduled:0,covered:0,sessions:0,monday:'2026-12-21'},streak:[]} as unknown as ProgressDTO;
  const html=renderToStaticMarkup(createElement(ProgressBrief,{progress}));
  expect(html).toContain('sin sesiones cerradas');
  expect(html).not.toContain('NaN');
});
