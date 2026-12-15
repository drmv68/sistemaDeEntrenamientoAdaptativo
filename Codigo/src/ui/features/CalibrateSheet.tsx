'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { isStrength } from '@/engines/units';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { NumberStepper } from '@/ui/primitives/NumberStepper';

export interface CalibrateSheetProps {
  open: boolean;
  onClose: () => void;
  onCalibrate: (payload: { ex_id: string; kg: number; reps: number }) => Promise<void>;
}

export function CalibrateSheet({ open, onClose, onCalibrate }: CalibrateSheetProps) {
  const { data, error } = useApi<{ id: string; name: string; step_kg: number }[]>(
    open ? '/api/plans?exercises' : null,
  );
  const exercises = (data ?? []).filter((ex) => isStrength(ex.id));
  const [selected, setExId] = useState('');
  const [search, setSearch] = useState('');
  const exId = selected || exercises[0]?.id || '';
  const [kg, setKg] = useState(25);
  const [reps, setReps] = useState(8);
  const [saving, setSaving] = useState(false);

  const selectedEx = exercises.find((e) => e.id === exId);
  const filtered = search.trim()
    ? exercises.filter((e) => e.name.toLowerCase().includes(search.trim().toLowerCase()))
    : exercises;

  const save = async () => {
    setSaving(true);
    try {
      await onCalibrate({ ex_id: exId, kg, reps });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={COPY.plans.calibrate}>
      <div className="space-y-4">
        <p className="text-xs text-[var(--muted)]">{COPY.plans.calibrateHint}</p>

        <div className="space-y-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar ejercicio…"
            className="w-full min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5">
            {filtered.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setExId(ex.id)}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  exId === ex.id
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                    : 'text-[var(--text-soft)] hover:bg-[var(--surface-hi)]'
                }`}
              >
                {ex.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <NumberStepper
            label="Peso"
            value={kg}
            step={selectedEx?.step_kg ?? 2.5}
            min={2.5}
            max={400}
            unit="kg"
            onChange={setKg}
          />
          <NumberStepper label="Reps" value={reps} step={1} min={1} max={25} onChange={setReps} />
        </div>

        {error && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {error}
          </p>
        )}
        <Button disabled={!selectedEx} full size="lg" loading={saving} onClick={save}>
          Guardar marca
        </Button>
      </div>
    </BottomSheet>
  );
}
