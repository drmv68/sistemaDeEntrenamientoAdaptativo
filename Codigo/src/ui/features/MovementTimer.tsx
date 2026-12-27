'use client';
import { Button } from '@/ui/primitives/Button';
import { useTimer } from '@/ui/hooks/useTimer';
import { useHaptics } from '@/ui/hooks/useHaptics';

// Solo mide la postura. El usuario confirma lo realizado antes de guardar la serie.
export function MovementTimer({
  seconds,
  onStart,
  onConfirm,
  label,
}: {
  seconds: number;
  onStart: () => void;
  onConfirm: () => void;
  label: string;
}) {
  const { vibrate } = useHaptics();
  const timer = useTimer(() => vibrate('timerEnd'), undefined, undefined, true);
  const active = timer.running && timer.remaining > 0;
  const finished = timer.running && !active;
  return (
    <>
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
      <Button
        full
        size="lg"
        aria-live="polite"
        onClick={onConfirm}
        className={finished ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--card)]' : ''}
      >
        {finished ? '✓ Confirmar serie' : '✓ ' + label}
      </Button>
    </>
  );
}
