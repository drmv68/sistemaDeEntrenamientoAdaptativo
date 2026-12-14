'use client';
import { prepareTone, finishTone, releaseTone } from '@/lib/restSound';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { notify } from '@/lib/trainingAlerts';
import { account } from '@/lib/apiClient';
import { COPY } from '@/config/copy';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { useTimer } from '@/ui/hooks/useTimer';
import { ProgressRing } from '@/ui/primitives/ProgressRing';

interface TimerCtx {
  start: (seconds: number) => void;
  skip: () => void;
  running: boolean;
}

const Ctx = createContext<TimerCtx>({ start: () => {}, skip: () => {}, running: false });

export function useRestTimer() {
  return useContext(Ctx);
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { vibrate } = useHaptics();
  const [sound, setSound] = useState(true);
  useEffect(() => releaseTone, []);
  const timer = useTimer(() => {
    if (sound) finishTone();
    vibrate('timerEnd');
    try {
      if (!localStorage.getItem('gym.alerts:' + account) || Notification.permission !== 'granted') return;
      void notify('Descanso terminado', 'descanso').catch(() => {});
    } catch {
      /* Los permisos son opcionales. */
    }
  });

  return (
    <Ctx.Provider
      value={{
        start: (seconds) => {
          if (sound) prepareTone();
          timer.start(seconds);
        },
        skip: timer.skip,
        running: timer.running,
      }}
    >
      {children}
      {timer.running && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-[#18181D]/95 px-4 py-2 shadow-2xl backdrop-blur-md transition-transform duration-200 ease-out"
        >
          <button
            type="button"
            className="min-h-10 px-1 text-xs text-zinc-300"
            aria-pressed={sound}
            aria-label="Sonido de descanso"
            onClick={() => {
              if (!sound) prepareTone();
              setSound(!sound);
            }}
          >
            {sound ? '♪' : 'Silencio'}
          </button>
          <ProgressRing value={timer.total > 0 ? timer.remaining / timer.total : 0} size={32} stroke={3} />
          <div className="min-w-[54px]">
            <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">{COPY.timer.rest}</p>
            <p className="text-sm font-semibold tabular-nums text-[#F4F4F5]">
              {Math.floor(timer.remaining / 60)}:{String(timer.remaining % 60).padStart(2, '0')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => timer.add(15)}
            className="min-h-[36px] rounded-full bg-white/10 px-3 text-xs font-medium text-[#F4F4F5] active:scale-95 cursor-pointer"
          >
            {COPY.timer.add}
          </button>
          <button
            type="button"
            onClick={timer.skip}
            className="min-h-[36px] px-2 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
          >
            {COPY.timer.skip}
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}
