'use client';
import { notFound } from 'next/navigation';
import { useState } from 'react';
import { MUSCLE_LABEL } from '@/config/muscles';
import { getMockSession } from '@/lib/mockData';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { useTimer } from '@/ui/hooks/useTimer';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { NumberStepper } from '@/ui/primitives/NumberStepper';
import { ProgressRing } from '@/ui/primitives/ProgressRing';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { StatusPill } from '@/ui/primitives/StatusPill';

export default function PreviewPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  const session = getMockSession();
  const sample = session.items[0]!;
  const [kg, setKg] = useState(sample.prediction.kg);
  const [reps, setReps] = useState(sample.prediction.reps);
  const [setsDone, setSetsDone] = useState(1);
  const { vibrate } = useHaptics();
  const timer = useTimer(() => vibrate('timerEnd'));

  return (
    <main className="mx-auto max-w-md space-y-5 px-4 py-6 pb-20">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs text-[var(--muted)]">Laboratorio Visual · F2</p>
          <h1 className="text-lg font-semibold">Estilo OLED + 3 Capas</h1>
        </div>
        <ProgressRing value={setsDone / sample.plan.sets} label={`${setsDone}/${sample.plan.sets}`} />
      </header>

      <section className="flex flex-wrap gap-2">
        <StatusPill status="fire" />
        <StatusPill status="solid" />
        <StatusPill status="tired" />
        <StatusPill status="rest" />
      </section>

      <Card state="fire" className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <SmartDisclosure
            title={sample.name}
            trigger={
              <div className="text-left">
                <span className="inline-block rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
                  {MUSCLE_LABEL[sample.chip]}
                </span>
                <h2 className="mt-1 text-base font-semibold underline decoration-[var(--border-hi)] underline-offset-4">
                  {sample.name}
                </h2>
              </div>
            }
            simple={() => (
              <div className="space-y-1">
                <p>{sample.layer1.tip}</p>
                <p className="text-xs text-[var(--muted)]">Toca (?) para ver el detalle técnico.</p>
              </div>
            )}
            tech={() => (
              <div className="space-y-1">
                <p>{sample.layer2.tech}</p>
                <p className="text-[var(--text)]">{sample.layer2.science}</p>
              </div>
            )}
          />
          <span className="text-xs tabular-nums text-[var(--muted)]">
            {setsDone}/{sample.plan.sets} series
          </span>
        </div>

        <p className="text-xs text-[var(--accent)]">{sample.prediction.reason_simple}</p>

        <div className="flex items-center justify-between gap-2">
          <NumberStepper label="Peso" value={kg} step={sample.step_kg} unit="kg" onChange={setKg} />
          <NumberStepper label="Reps" value={reps} step={1} min={1} max={30} onChange={setReps} />
        </div>

        <div className="flex gap-2">
          <Button
            full
            onClick={() => {
              vibrate('done');
              setSetsDone((s) => (s >= sample.plan.sets ? 0 : s + 1));
              timer.start(sample.plan.rest_s);
            }}
          >
            ✓ Serie hecha
          </Button>
          <Button variant="ghost" onClick={() => timer.skip()}>
            Reset
          </Button>
        </div>

        {timer.running && (
          <div className="flex items-center justify-between rounded-xl bg-[var(--surface-inset)] px-3 py-2 text-xs">
            <span className="tabular-nums font-semibold text-[var(--accent)]">
              Descanso: {Math.floor(timer.remaining / 60)}:{String(timer.remaining % 60).padStart(2, '0')}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => timer.add(15)}
                className="text-[var(--text)] underline cursor-pointer"
              >
                +15 s
              </button>
              <button
                type="button"
                onClick={() => timer.skip()}
                className="text-[var(--muted)] cursor-pointer"
              >
                Saltar
              </button>
            </div>
          </div>
        )}
      </Card>

      <section className="space-y-2">
        <p className="text-xs text-[var(--muted)]">Estados de carga (Skeleton)</p>
        <Skeleton className="h-14 w-full" />
      </section>
    </main>
  );
}
