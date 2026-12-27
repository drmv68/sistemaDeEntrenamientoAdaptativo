import { expect, it } from 'vitest';
import { clockView, duration, extend, recordSet, validClock } from '../sessionClock';

const now = 1700000000000;
const clock = recordSet(null,now,90);
it('reconstruye el excedente sin acumular ticks al bloquear Safari', () => {
  expect(clockView(JSON.parse(JSON.stringify(clock)),now+124000))
    .toEqual({remaining:0,overtime:34,elapsed:169});
});
it('extiende desde el final o desde ahora sin reiniciar el total', () => {
  expect(extend(clock,now+60000,30).restEndAt).toBe(now+120000);
  const again = extend(clock,now+100000,60);
  expect(again.restEndAt).toBe(now+160000);
  expect(again.startedAt).toBe(clock.startedAt);
});
it('terminar el descanso mantiene el reloj de sesión', () => {
  const next = extend(clock,now+20000,0);
  expect(clockView(next,now+23000).overtime).toBe(3);
  expect(recordSet(next,now+23000,30).startedAt).toBe(clock.startedAt);
});
it('descarta caché corrupta, futura o inactiva más de veinte minutos', () => {
  expect(validClock(clock,now+1200000)).toBe(true);
  expect(validClock(clock,now+1200001)).toBe(false);
  expect(validClock(clock,now-1)).toBe(false);
  expect(validClock({...clock,restEndAt:NaN},now)).toBe(false);
});
it('acota el cierre olvidado sin quitar descansos entre series', () => {
  expect(duration([now,now+600000],now+28800000)).toEqual({minutes:12,clamped:true,measured:false});
  expect(duration([now],now+60000,now-60000)).toEqual({minutes:2,clamped:false,measured:true});
  expect(duration([],now)).toBeNull();
});

it('una actividad de 30 min termina aunque el descanso inactivo caducaría a los 20', () => {
  const movement = recordSet(null, now, 1800);
  const after = now + 1800100;
  expect(validClock(movement, after)).toBe(false);
  expect(validClock(movement, after, true)).toBe(true);
  expect(clockView(movement, after).remaining).toBe(0);
  expect(validClock(movement, after + 1200000, true)).toBe(false);
});
