'use client';
import { useState } from 'react';
import { CHECKIN_DEFAULTS } from '@/config/constants';
import { COPY } from '@/config/copy';
import type { CheckIn, Energy, Pain } from '@/types/contracts';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { NumberStepper } from '@/ui/primitives/NumberStepper';

export interface DailyCheckInProps {
  initial?: CheckIn;
  onSave: (checkin: CheckIn) => void;
}

const ENERGY_ICONS: Record<Energy, string> = {
  1: '😫',
  2: '😕',
  3: '😐',
  4: '🙂',
  5: '⚡',
};

export function DailyCheckIn({ initial, onSave }: DailyCheckInProps) {
  const [open, setOpen] = useState(false);
  const [sleep, setSleep] = useState(initial?.sleep_h ?? CHECKIN_DEFAULTS.sleep_h);
  const [energy, setEnergy] = useState<Energy>(initial?.energy ?? CHECKIN_DEFAULTS.energy);
  const [pain, setPain] = useState<Pain>(initial?.pain ?? CHECKIN_DEFAULTS.pain);
  const saved = Boolean(initial);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ boxShadow: 'var(--shadow-card)' }}
        className="flex w-full min-h-[46px] items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-left text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer transition-colors"
      >
        <span>
          {saved ? `✓ ${initial!.sleep_h} h de sueño · ${ENERGY_ICONS[initial!.energy]}` : COPY.checkin.title}
        </span>
        <span className="text-[11px] font-medium text-[var(--accent)]">{saved ? 'Editar' : 'Opcional'}</span>
      </button>
    );
  }

  return (
    <Card elevated className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-[var(--text)]">{COPY.checkin.title}</span>
        <button
          type="button"
          onClick={() => {
            setSleep(initial?.sleep_h ?? CHECKIN_DEFAULTS.sleep_h);
            setEnergy(initial?.energy ?? CHECKIN_DEFAULTS.energy);
            setPain(initial?.pain ?? CHECKIN_DEFAULTS.pain);
            setOpen(false);
          }}
          className="text-xs text-[var(--muted)] cursor-pointer"
        >
          Cerrar
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--muted)]">{COPY.checkin.sleep}</span>
        <NumberStepper value={sleep} step={0.5} min={3} max={12} unit="h" onChange={setSleep} />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--muted)]">{COPY.checkin.energy}</span>
        <div className="flex gap-1.5">
          {([1, 2, 3, 4, 5] as Energy[]).map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setEnergy(e)}
              className={`h-10 w-10 rounded-xl text-base border transition-transform cursor-pointer ${
                energy === e
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] scale-105'
                  : 'border-[var(--border)] bg-[var(--surface)] opacity-75'
              }`}
            >
              {ENERGY_ICONS[e]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--muted)]">{COPY.checkin.pain} (0–3)</span>
        <div className="flex gap-1.5">
          {([0, 1, 2, 3] as Pain[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPain(p)}
              className={`h-10 w-10 rounded-xl text-xs font-semibold border cursor-pointer ${
                pain === p
                  ? 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <Button
        full
        onClick={() => {
          onSave({ sleep_h: sleep, energy, pain });
          setOpen(false);
        }}
      >
        {COPY.checkin.save}
      </Button>
    </Card>
  );
}
