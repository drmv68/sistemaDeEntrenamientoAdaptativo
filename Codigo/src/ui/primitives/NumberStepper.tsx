'use client';
import { useEffect, useRef } from 'react';
import { useHaptics } from '@/ui/hooks/useHaptics';

export interface NumberStepperProps {
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  label?: string;
  onChange: (next: number) => void;
}

const cleanNum = (n: number) => Number(n.toFixed(2));

export function NumberStepper({
  value,
  step = 1,
  min = 0,
  max = 999,
  unit,
  label,
  onChange,
}: NumberStepperProps) {
  const { vibrate } = useHaptics();
  const valRef = useRef(value);
  const holdTimeout = useRef<number | null>(null);
  const holdInterval = useRef<number | null>(null);

  useEffect(() => {
    valRef.current = value;
  }, [value]);

  const stopHold = () => {
    if (holdTimeout.current !== null) window.clearTimeout(holdTimeout.current);
    if (holdInterval.current !== null) window.clearInterval(holdInterval.current);
    holdTimeout.current = null;
    holdInterval.current = null;
  };

  useEffect(() => stopHold, []);

  const applyDelta = (dir: -1 | 1) => {
    const next = cleanNum(Math.min(max, Math.max(min, valRef.current + dir * step)));
    if (next !== valRef.current) {
      valRef.current = next;
      vibrate('tap');
      onChange(next);
    }
  };

  const startHold = (dir: -1 | 1) => {
    stopHold();
    applyDelta(dir);
    holdTimeout.current = window.setTimeout(() => {
      holdInterval.current = window.setInterval(() => applyDelta(dir), 120);
    }, 400);
  };

  const btnCls =
    'flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface)] text-lg font-semibold text-[var(--text)] hover:bg-[var(--surface-hi)] active:scale-95 transition-transform duration-150 select-none cursor-pointer touch-manipulation';

  return (
    <div className="flex flex-col items-center gap-1">
      {label && <span className="text-[11px] text-[var(--muted)]">{label}</span>}
      <div className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--surface-inset)] p-1 border border-[var(--border)]">
        <button
          type="button"
          aria-label={`Restar ${label ?? ''}`}
          className={btnCls}
          onPointerDown={() => startHold(-1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
        >
          −
        </button>
        <div className="min-w-[54px] px-1 text-center font-semibold tabular-nums text-[var(--text)]">
          <span className="text-base">{value}</span>
          {unit && <span className="ml-0.5 text-xs text-[var(--muted)]">{unit}</span>}
        </div>
        <button
          type="button"
          aria-label={`Sumar ${label ?? ''}`}
          className={btnCls}
          onPointerDown={() => startHold(1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
        >
          +
        </button>
      </div>
    </div>
  );
}
