'use client';
import { useCallback } from 'react';

export type HapticKind = 'tap' | 'done' | 'timerEnd' | 'error';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 10,
  done: 15,
  error: [75, 50, 75, 50, 75],
  timerEnd: [40, 60, 40],
};

export function useHaptics() {
  const vibrate = useCallback((kind: HapticKind | number = 'tap') => {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(typeof kind === 'number' ? kind : PATTERNS[kind]);
    } catch {
      // Ignora dispositivos sin permiso háptico
    }
  }, []);

  return { vibrate };
}
