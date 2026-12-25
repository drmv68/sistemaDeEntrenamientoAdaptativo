'use client';
import { useTimer } from '@/ui/hooks/useTimer';
import { useHaptics } from '@/ui/hooks/useHaptics';

// Solo mide la postura. El usuario confirma lo realizado antes de guardar la serie.
export function MovementTimer({ seconds, onStart }: { seconds: number; onStart: () => void }) {
  const { vibrate } = useHaptics();
  const timer = useTimer(() => vibrate('timerEnd'), undefined, undefined, true);
  const active = timer.running && timer.remaining > 0;
  return (
    <button
      type="button"
      className="min-h-11 w-full rounded-xl bg-[var(--accent-soft)] text-sm font-semibold tabular-nums text-[var(--accent)]"
      onClick={() => {
        if (active) timer.skip();
        else {
          onStart();
          timer.start(seconds);
        }
      }}
    >
      {active
        ? timer.remaining + ' s · Detener'
        : timer.running
          ? 'Tiempo cumplido · Repetir'
          : '▷ Medir ' + seconds + ' s'}
    </button>
  );
}
