'use client';
import { Volume2, VolumeX } from 'lucide-react';
import { prepareTone, finishTone, releaseTone } from '@/lib/restSound';
import {
  createContext,
  useRef,
  useMemo,
  useImperativeHandle,
  type Ref,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { notify } from '@/lib/trainingAlerts';
import { restAlertsEnabled } from '@/lib/restAlerts';
import { COPY } from '@/config/copy';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { useTimer } from '@/ui/hooks/useTimer';
import { ProgressRing } from '@/ui/primitives/ProgressRing';

interface TimerCtx {
  start: (seconds: number) => void;
  skip: () => void;
  sound: boolean;
  toggleSound: () => void;
}

const TimerActionsContext = createContext<TimerCtx>({
  start: () => {},
  skip: () => {},
  sound: true,
  toggleSound: () => {},
});

export function useRestTimer() {
  return useContext(TimerActionsContext);
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const controls = useRef<Pick<TimerCtx, 'start' | 'skip'>>(null);
  const [sound, setSound] = useState(true);
  useEffect(() => releaseTone, []);
  const actions = useMemo<TimerCtx>(
    () => ({
      start(seconds) {
        if (sound) prepareTone();
        controls.current?.start(seconds);
      },
      skip() {
        controls.current?.skip();
      },
      sound,
      toggleSound() {
        if (!sound) prepareTone();
        setSound((prev) => !prev);
      },
    }),
    [sound],
  );
  return (
    <TimerActionsContext.Provider value={actions}>
      {children}
      <FloatingTimerPill controls={controls} />
    </TimerActionsContext.Provider>
  );
}

function FloatingTimerPill({ controls }: { controls: Ref<Pick<TimerCtx, 'start' | 'skip'>> }) {
  const { sound, toggleSound } = useRestTimer();
  const { vibrate } = useHaptics();
  const timer = useTimer(() => {
    if (sound) finishTone();
    vibrate('timerEnd');
    if (restAlertsEnabled()) void notify('Descanso terminado', 'descanso').catch(() => {});
  });

  const { start, skip } = timer;
  useImperativeHandle(controls, () => ({ start, skip }), [start, skip]);
  if (!timer.running) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ boxShadow: 'var(--shadow-float)' }}
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-hi)] bg-[var(--card)]/95 px-3 py-2 backdrop-blur-md transition-transform duration-200 ease-out"
    >
      <button
        type="button"
        className="flex min-h-10 min-w-8 items-center justify-center text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
        aria-pressed={sound}
        aria-label="Sonido de descanso"
        onClick={toggleSound}
      >
        {sound ? <Volume2 size={16} /> : <VolumeX size={16} className="opacity-60" />}
      </button>
      <ProgressRing value={timer.total > 0 ? timer.remaining / timer.total : 0} size={32} stroke={3} />
      <div className="min-w-[54px]">
        <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">{COPY.timer.rest}</p>
        <p className="text-sm font-semibold tabular-nums text-[var(--text)]">
          {Math.floor(timer.remaining / 60)}:{String(timer.remaining % 60).padStart(2, '0')}
        </p>
      </div>
      <button
        type="button"
        onClick={() => timer.add(15)}
        className="min-h-[36px] rounded-full bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] active:scale-95 cursor-pointer"
      >
        {COPY.timer.add}
      </button>
      <button
        type="button"
        onClick={timer.skip}
        className="min-h-[36px] px-2 text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
      >
        {COPY.timer.skip}
      </button>
    </div>
  );
}
