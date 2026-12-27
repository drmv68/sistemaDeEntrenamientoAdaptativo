'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readPref, writePref } from '@/lib/clientPrefs';
import { type Clock, validClock, recordSet, extend, clockView } from '@/lib/sessionClock';

// El proveedor monta una instancia por turno. Los ticks solo repintan.
export function useTimer(onEnd?: () => void, key?: string, turn?: string, stopAtZero = false) {
  const [clock,setClock] = useState<Clock | null>(() => {
    const saved = key ? readPref<Clock & {turn:string}>(key) : null;
    return validClock(saved,Date.now()) && saved.turn === turn ? saved : null;
  });
  const [now,setNow] = useState(Date.now);
  const callback = useRef(onEnd);
  const notified = useRef(false);
  useEffect(() => { callback.current = onEnd; },[onEnd]);

  const save = useCallback((next: Clock | null) => {
    if (key) {
      if (next) writePref(key,{...next,turn});
      else if (readPref<{turn:string}>(key)?.turn === turn) writePref(key,undefined);
    }
    notified.current = false;
    setNow(Date.now());
    setClock(next);
  },[key,turn]);
  const skip = useCallback(() => save(null),[save]);
  const start = useCallback((seconds: number) => save(recordSet(clock,Date.now(),seconds)),[clock,save]);
  const add = useCallback((seconds: number) => {
    if (validClock(clock,Date.now())) save(extend(clock,Date.now(),seconds));
    else skip();
  },[clock,save,skip]);

  useEffect(() => {
    if (!clock) return;
    const tick = () => {
      const at = Date.now();
      // Una medición de actividad puede durar más de 20 min. El límite de inactividad
      // sigue aplicándose al descanso entre series y a los relojes restaurados.
      if (!validClock(clock,at,stopAtZero)) return skip();
      if (!notified.current && clock.restTargetS && at >= clock.restEndAt) {
        notified.current = true;
        if (at-clock.restEndAt < 3000) callback.current?.();
        if (stopAtZero) window.clearInterval(id);
      }
      setNow(at);
    };
    const id = window.setInterval(tick,1000);
    document.addEventListener('visibilitychange',tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange',tick);
    };
  },[clock,skip,stopAtZero]);
  const view = clock ? clockView(clock,now) : {remaining:0,overtime:0,elapsed:0};
  return {...view,total:clock?.restTargetS ?? 0,running:!!clock, start, add, skip};
}
