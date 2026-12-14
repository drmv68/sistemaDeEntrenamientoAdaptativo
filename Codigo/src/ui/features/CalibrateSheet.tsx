'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { useApi } from '@/ui/hooks/useApi';
import { isStrength } from '@/engines/units';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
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
  const exId = selected || exercises[0]?.id || '';
  const [kg, setKg] = useState(25);
  const [reps, setReps] = useState(8);
  const [saving, setSaving] = useState(false);

  const selectedEx = exercises.find((e) => e.id === exId);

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
        <p className="text-xs text-[#A1A1AA]">{COPY.plans.calibrateHint}</p>

        <select
          value={exId}
          onChange={(e) => setExId(e.target.value)}
          className="w-full min-h-[46px] rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-[#F4F4F5]"
        >
          {exercises.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name}
            </option>
          ))}
        </select>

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

        {error && <p role="alert">{error}</p>}
        <Button disabled={!selectedEx} full size="lg" loading={saving} onClick={save}>
          Guardar marca
        </Button>
      </div>
    </BottomSheet>
  );
}
