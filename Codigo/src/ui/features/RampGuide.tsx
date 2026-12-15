'use client';
import { Flame } from 'lucide-react';
import { useState } from 'react';
import { warmup } from '@/engines/recovery';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';

const RAMP_EXPLAIN: Record<number, { title: string; reps: string; simple: string; tech: string }> = {
  40: {
    title: 'Aproximación ligera (40 %)',
    reps: '8–10 reps suaves',
    simple:
      'Es tu primer contacto con el movimiento usando menos de la mitad del peso real. Sirve para lubricar articulaciones, recordar el recorrido y preparar el cuerpo sin cansarte.',
    tech:
      '40 % de la carga de trabajo · RPE < 4 · Baja tensión mecánica, incrementa flujo sinovial y temperatura local sin acumular fatiga metabólica.',
  },
  60: {
    title: 'Activación media (60 %)',
    reps: '4–6 reps controladas',
    simple:
      'Peso intermedio para despertar las fibras musculares y sentir estabilidad antes de cargar en serio. Hazlas rápidas al subir, controladas al bajar y para mucho antes de fatigarte.',
    tech:
      '60 % de la carga de trabajo · Potenciación neuromuscular inicial (PAP) sin depleción significativa de fosfocreatina.',
  },
  80: {
    title: 'Toque de preparación (80 %)',
    reps: '2–3 reps firmes',
    simple:
      'Solo 2 o 3 repeticiones muy limpias cerca de tu peso real. Le avisan a tu cerebro y tendones que ya viene la serie buena, para que el primer levantamiento no se sienta pesado de golpe.',
    tech:
      '80 % de la carga de trabajo · Reclutamiento de unidades motoras de alto umbral con volumen mínimo (2–3 reps) para preservar rendimiento en S1.',
  },
};

export function RampGuide() {
  const [targetKg, setTargetKg] = useState(60);
  const [step, setStep] = useState(2.5);
  const steps = warmup(targetKg, step);

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame size={15} className="text-[var(--fire)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--text)]">Series de aproximación</span>
        </div>
        <span className="text-[10px] text-[var(--muted)]">Toca cada % para entender</span>
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--muted)]">
        Son 3 mini-series rápidas antes de tu peso fuerte en ejercicios pesados. No cuentan como series efectivas ni deben cansarte.
      </p>

      <div className="flex items-center gap-2">
        <label className="flex-1 text-[11px] text-[var(--muted)]">
          Peso de tu serie real (kg)
          <input
            type="number"
            inputMode="decimal"
            min="5"
            max="400"
            step="any"
            value={targetKg || ''}
            onChange={(e) => setTargetKg(Math.max(0, Number(e.target.value)))}
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>
        <div className="w-24 text-[11px] text-[var(--muted)]">
          Salto
          <div className="mt-1 grid grid-cols-2 gap-1">
            {[2.5, 5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStep(s)}
                className={`min-h-[38px] rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                  step === s
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {steps.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {steps.map((r) => {
            const info = RAMP_EXPLAIN[r.percent];
            return (
              <SmartDisclosure
                key={r.percent}
                title={info?.title ?? `Aproximación ${r.percent} %`}
                className="w-full"
                trigger={
                  <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-center transition-colors hover:border-[var(--accent-border)] cursor-pointer">
                    <p className="text-[10px] font-semibold text-[var(--accent)]">{r.percent} %</p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums text-[var(--text)]">{r.load} kg</p>
                    <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                      {r.percent === 40 ? '8–10 reps' : r.percent === 60 ? '4–6 reps' : '2–3 reps'}
                    </p>
                  </div>
                }
                simple={() => (
                  <div className="space-y-1.5">
                    <p className="font-medium text-[var(--accent)]">
                      {r.load} kg · {info?.reps}
                    </p>
                    <p>{info?.simple}</p>
                  </div>
                )}
                tech={() => <p>{info?.tech}</p>}
              />
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--muted)]">
          Con cargas muy ligeras no necesitas series de aproximación; basta el calentamiento inicial.
        </p>
      )}
    </div>
  );
}
