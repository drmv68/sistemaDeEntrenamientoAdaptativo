import {it,expect} from 'vitest';
import {trendInterval} from '../trendInterval';
import {NutritionEngine} from '../NutritionEngine';
import {diagnose} from '../insights';
import {addDays} from '../math';

const start = '2026-01-01';
function nutrition(weights:number[],days = 21) {
  return new NutritionEngine().compute({goal:'cut',weight_kg:80,start_date:start,
    today:addDays(start,days),body_weights:weights.map((kg,i)=>({date:addDays(start,i*7),kg}))});
}
it('exige tres semanas completas e ignora la semana en curso al decidir',()=>{
  expect(nutrition([80,78,76],20).rate_kg_week).toBeNull();
  expect(nutrition([80,78,76,95])).toMatchObject({rate_kg_week:-2,rapidLoss:true,kcal_adjust:200});
});
it('un cambio ruidoso no activa una recomendación',()=>{
  expect(nutrition([80,83,77])).toMatchObject({kcal_adjust:0,rapidLoss:false});
});
it('pondera por cantidad de pesajes y conserva huecos del calendario',()=>{
  const result=trendInterval([{x:0,y:0,weight:1},{x:1,y:1,weight:1},{x:3,y:6,weight:2}]);
  expect(result?.slope).toBeCloseTo(19/9);
});
it('exige cuatro fechas y una pendiente suficientemente clara',()=>{
  const test=(values:number[])=>diagnose(values.map((e1rm,i)=>({date:addDays(start,i*7),e1rm})));
  expect(test([60,57,54]).declining).toBe(false);
  expect(test([60,57,54,51]).declining).toBe(true);
  expect(test([48,60,57,54]).declining).toBe(false);
});

it('usa el cuantil bilateral del 80 % con un grado de libertad',()=>{
  const result=trendInterval([0,1,0].map((y,x)=>({x,y,weight:1})));
  expect(result?.margin).toBeCloseTo(3.0776835 / Math.sqrt(3),6);
});
