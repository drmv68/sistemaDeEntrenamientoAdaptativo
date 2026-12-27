// @vitest-environment happy-dom
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {expect, afterEach, it, vi} from 'vitest';
import PlanesPage from '@/app/(main)/planes/page';
import {setAccount} from '../apiClient';
import {userRepo} from '@/services/userRepo';

const db = vi.hoisted(()=>({
  select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(), gte:vi.fn(),
}));
vi.mock('server-only',()=>({}));
vi.mock('@/lib/supabase',()=>({getSupabase:()=>({from:()=>db})}));
vi.mock('@/ui/Account',()=>({useAccount:()=>({admin:false}),UI_EVENTS:{goalUpdated:'goal'}}));
vi.mock('@/ui/primitives/ConfirmSheet',()=>({useConfirm:()=>vi.fn()}));
vi.mock('@/ui/features/GoalPickerSheet',()=>({GoalPickerSheet:()=>null}));
vi.mock('@/ui/features/PlanCard',()=>({PlanCard:()=>null}));

afterEach(()=>{setAccount('');localStorage.clear();vi.unstubAllGlobals();});
it.each([true,false])('Planes consulta la agenda una sola vez si hay plan activo (%s)',async active=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  setAccount('plan-'+active);
  const paths:string[]=[];
  vi.stubGlobal('fetch',async(path:string)=>{
    paths.push(path);
    return Response.json({ok:true,data:path==='/api/plans'?[{id:'a',active}]:[]});
  });
  const root=createRoot(document.createElement('div'));
  try {
    await act(async()=>root.render(createElement(PlanesPage)));
    expect(paths).toEqual(active?['/api/plans','/api/plans?agenda']:['/api/plans']);
  } finally { act(()=>root.unmount()); }
});
it('agenda distingue reloj iniciado, series, cierre y chequeo sin traer el historial completo',async()=>{
  const date='2026-12-28';
  db.gte.mockResolvedValueOnce({data:[
    {run:'r',session_date:date,day_key:'am@r',started:true},
    {run:'r',session_date:date,day_key:'pm@r',first:'press'},
    {run:'r',session_date:date,day_key:'t@r',closed_at:date},
    {run:'r',session_date:date,day_key:'check@r'},
    {run:'old',session_date:date,day_key:'other@old',started:true},
  ]});
  const result=await userRepo.agendaMarks('u','p','r',date);
  expect(result.get(date)).toEqual(new Set(['am','pm','t']));
  expect(db.eq).toHaveBeenCalledWith('user_id','u');
  expect(db.eq).toHaveBeenCalledWith('plan_id','p');
  expect(db.select.mock.calls[0]![0]).toContain('sets->0->>ex_id');
});
