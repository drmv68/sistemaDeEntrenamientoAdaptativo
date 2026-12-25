import {expect,it} from 'vitest';
import {weekReview} from '../weekReview';
import type {SessionLog,UserState,Exercise} from '@/types/contracts';
const state = {active_plan_id:'plan',run_id:'now',e1rm_map:{}} as UserState;
const map = new Map([['press',{name:'Press'} as Exercise]]);
function turn(date:string,reps=10,kg=50) {
 return {plan_id:'plan',day_key:'lun',session_date:date,closed_at:date+'T12:01:00Z',log_obj:{
  run_id:'now',sets:[{ex_id:'press',kg,reps,done_at:date+'T12:00:00Z'}]
 }} as SessionLog;
}
const monday='2026-12-21';
const review=(...logs:SessionLog[])=>weekReview(logs,state,'2026-12-24',map);
it('cuenta dos turnos como un día y compara el lunes anterior',()=>{
 const pm=turn(monday);pm.day_key='lun_pm';
 expect(review(turn(monday),pm,turn('2026-12-14',8))).toMatchObject({
  sessions:2,days:1,sets:2,daily:[2,0,0,0,0,0,0],win:expect.stringContaining('8 a 10')});
});
it('no mezcla ciclos, sesiones abiertas, cierres pendientes ni series estimadas',()=>{
 const a=turn(monday),b=turn(monday),c=turn(monday),d=turn(monday);
 a.log_obj.run_id='other';b.closed_at=null;c.log_obj.pending_close=true;d.log_obj.sets[0]!.confirmed=false;
 expect(review(a,b,c,d,turn('2026-12-25')).sets).toBe(0);
});
it('no confunde menos peso o una descarga con una victoria',()=>{
 const prev=turn('2026-12-14',8);
 expect(review(turn(monday,12,40),prev).win).toBeUndefined();
 prev.log_obj.deload=true;
 expect(review(turn(monday),prev).win).toBeUndefined();
});
it('cuenta series retroactivas confirmadas sin inventar tiempo',()=>{
 const a=turn(monday);a.log_obj.retroactive=true;a.log_obj.confirmed=['press'];
 expect(review(a)).toMatchObject({timed:0,sets:1});
});
