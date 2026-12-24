import {it,expect} from 'vitest';
import {CATALOG_BY_ID} from '@/config/exerciseCatalog';
import {BaselineEngine} from '../BaselineEngine';
import {calibrationOptions} from '../calibration';
import type { Plan } from '@/types/contracts';
const map = new Map(CATALOG_BY_ID);
const cfg = {sex:'M' as const, level:'intermedio' as const, weight_kg:80};
const test = new BaselineEngine(cfg).fromTest(25,8,0);
it('sugiere ejercicios del plan sin repetir los que tienen historial',()=>{
 const plan = {plan_obj:{weeks:{1:{lun:[{ex_id:'press_inclinado_30'},{ex_id:'jalon_ancho'}]}}}} as unknown as Plan;
 const options=calibrationOptions(plan,map,{jalon_ancho:test});
 expect(options.filter(o=>o.suggested).map(o=>o.id)).toEqual(['press_inclinado_30']);
 expect(options[0]?.suggested).toBe(true);
 expect(calibrationOptions(null,map,{}).some(o=>o.suggested)).toBe(false);
});
it('no transfiere una marca en revisión y respeta cero repeticiones en reserva',()=>{
 expect(test.e1rm).toBeCloseTo(31.67);
 const engine=new BaselineEngine({...cfg,catalog:map,history:{press_inclinado_30:{...test,pending_jump:{date:'2026-12-24',kg:90,estimate:110}}}});
 expect(engine.compute({exercise:map.get('press_pecho_maquina')!,target:{reps:8,rir:1}}).source).toBe('estimate');
});
