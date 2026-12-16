'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useTimer(onEnd?: () => void) {
  const [remaining, setRemaining] = useState(0);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(false);
  const endAtRef = useRef<number>(0);
  const onEndRef = useRef(onEnd);

  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  const stop = useCallback(() => {
    if (endAtRef.current) window.dispatchEvent(new CustomEvent('gym:rest', { detail: 0 }));
    endAtRef.current = 0;
    setRunning(false);
    setRemaining(0);
    setTotal(0);
  }, []);

  const start = useCallback((seconds: number) => {
    const clean = Math.max(1, Math.round(seconds));
    endAtRef.current = Date.now() + clean * 1000;
    setTotal(clean);
    setRemaining(clean);
    setRunning(true);
  }, []);

  const add = useCallback((deltaSeconds: number) => {
    if (!endAtRef.current) return;
    endAtRef.current += deltaSeconds * 1000;
    window.dispatchEvent(new CustomEvent('gym:rest', { detail: endAtRef.current }));
    setTotal((t) => Math.max(1, t + deltaSeconds));
    setRemaining(Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000)));
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const left = Math.ceil((endAtRef.current - Date.now()) / 1000);
      if (left <= 0) {
        window.clearInterval(id);
        endAtRef.current = 0;
        setRunning(false);
        setRemaining(0);
        onEndRef.current?.();
      } else {
        setRemaining((prev) => (prev === left ? prev : left));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  return { remaining, total, running, start, add, skip: stop };
}
