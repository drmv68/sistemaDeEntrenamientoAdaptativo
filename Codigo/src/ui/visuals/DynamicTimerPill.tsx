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
import { useAccount } from '@/ui/Account';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { useTimer } from '@/ui/hooks/useTimer';
import { ProgressRing } from '@/ui/primitives/ProgressRing';

interface TimerCtx {
  bind: (turn:string) => void;
  start: (seconds: number) => void;
  skip: () => void;
  sound: boolean;
  toggleSound: () => void;
}

const TimerActionsContext = createContext<TimerCtx>({
  bind: () => {},
  start: () => {},
  skip: () => {},
  sound: true,
  toggleSound: () => {},
});

export function useRestTimer() {
  return useContext(TimerActionsContext);
}

export function TimerProvider({ children }: { children: ReactNode }) {
  const { id } = useAccount();
  const [turn,bind] = useState("");
  const storage = turn ? 'gym.clock:' + id : undefined;
  const controls = useRef<Pick<TimerCtx, 'start' | 'skip'>>(null);
  const [sound, setSound] = useState(true);
  useEffect(() => releaseTone, []);
  const actions = useMemo<TimerCtx>(
    () => ({
      bind,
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
      <FloatingTimerPill key={JSON.stringify([id,turn])} turn={turn} storage={storage} controls={controls} />
    </TimerActionsContext.Provider>
  );
}

function FloatingTimerPill({ controls, storage, turn }: { turn: string; storage?: string; controls: Ref<Pick<TimerCtx, 'start' | 'skip'>> }) {
  const [open,setOpen] = useState(false);
  const { sound, toggleSound } = useRestTimer();
  const { vibrate } = useHaptics();
  const timer = useTimer(() => {
    if (sound) finishTone();
    vibrate('timerEnd');
    if (restAlertsEnabled()) void notify('Descanso terminado', 'descanso').catch(() => {});
  }, storage, turn);

  const { skip } = timer;
  const start = timer.start;
  useImperativeHandle(controls, () => ({ start(seconds) { setOpen(false); start(seconds); }, skip }), [start, skip]);
  if (!timer.running) return null;
  const rest = timer.remaining > 0;
  const fmt = (s:number) => String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');
  const change = (seconds:number) => { timer.add(seconds); setOpen(false); };
  return (
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-3xl border border-[var(--border-hi)] bg-[var(--card)] px-3 text-sm shadow-lg">
      {open && <div className="flex flex-wrap items-center justify-center gap-3 border-b border-[var(--border)] text-xs [&>button]:min-h-11">
        <button type="button" onClick={() => change(30)}>{rest ? '+30 s' : 'Descansar 30 s'}</button>
        <button type="button" onClick={() => change(60)}>+1 min</button>
        {rest && <button type="button" onClick={() => change(0)}>Terminar descanso</button>}
        <button type="button" aria-pressed={sound} aria-label="Sonido de descanso" onClick={toggleSound}>
          {sound ? <Volume2 size={18}/> : <VolumeX size={18}/>}
        </button>
      </div>}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center justify-center gap-2 tabular-nums">
        <ProgressRing value={timer.total ? timer.remaining/timer.total : 0} size={24} stroke={3}/>
        <strong>{rest ? 'Descanso ' + fmt(timer.remaining) : 'En serie +' + fmt(timer.overtime)}</strong>
        <span className="text-xs text-[var(--muted)]">Total ≈{fmt(timer.elapsed)}</span>
        <span aria-hidden>{open ? '⌄' : '⌃'}</span>
      </button>
    </div>
  );
}
