import {it,expect,vi} from 'vitest';
import { userRepo } from '@/services/userRepo';
const from = vi.hoisted(()=>vi.fn());
vi.mock('server-only',()=>({}));
vi.mock('@/lib/supabase',()=>({getSupabase:()=>({from})}));
it('historial paginado de asistencia filtra cuenta, plan, ciclo y cierres sin descargar las series',async()=>{
  const row={session_date:'2026-01-01',day_key:'lun_am@r',merged:true,origins:['lun_am','lun_pm',null],status:'solid'};
  const page=vi.fn().mockResolvedValueOnce({data:Array(250).fill(row)}).mockResolvedValueOnce({data:[row]});
  const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),
    lt:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),range:vi.fn().mockReturnThis(),
    order:vi.fn().mockReturnThis(),or:vi.fn().mockReturnThis(),not:vi.fn().mockReturnThis(),
    then:(resolve:(r:unknown)=>void)=>page().then(resolve)};
  from.mockReturnValue(query);
  const history=await userRepo.earlierVisits('u','p','r','2025-12-01','2026-01-31');
  expect(history).toHaveLength(251);
  expect(history[0]).toMatchObject({day_key:'lun_am',log_obj:{source_day_keys:['lun_am','lun_pm']}});
  expect(query.select.mock.calls[0]![0]).not.toContain('sets');
  expect(query.eq.mock.calls.slice(0,3)).toEqual([['user_id','u'],['plan_id','p'],['log_obj->>run_id','r']]);
  expect(query.not).toHaveBeenCalledWith('closed_at','is',null);
  expect(query.or.mock.calls[0]![0]).toContain('pending_close');
  expect(query.range.mock.calls).toEqual([[0,249],[250,499]]);
});
