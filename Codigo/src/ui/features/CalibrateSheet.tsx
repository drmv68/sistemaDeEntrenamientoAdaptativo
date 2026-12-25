'use client';
import { useState } from 'react';
import { epley, roundTo } from '@/engines/math';
import { COPY } from '@/config/copy';
import { isStrength } from '@/engines/units';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { NumberStepper } from '@/ui/primitives/NumberStepper';

export interface CalibrateSheetProps {
  open: boolean;
  onClose: () => void;
  onCalibrate: (payload: { ex_id: string; kg: number; reps: number; rir?: number }) => Promise<string | null>;
}

export function CalibrateSheet({ open, onClose, onCalibrate }: CalibrateSheetProps) {
  const { data, error } = useApi<{ id: string; name: string; step_kg: number; known?: boolean; suggested?: boolean; inPlan?: boolean }[]>(
    open ? '/api/plans?exercises' : null,
  );
  const exercises = (data ?? []).filter((ex) => isStrength(ex.id));
  const [selected, setExId] = useState('');
  const [search, setSearch] = useState('');
  const exId = selected;
  const [rir, setRir] = useState('');
  const [problem, report] = useState<string | null>(null);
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
      const message = await onCalibrate({ ex_id: exId, kg, reps, ...(rir ? {rir:Number(rir)} : {}) });
      if (message) report(message);
      else onClose();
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
            onChange={(e) => { setSearch(e.target.value); setExId(''); report(null); }}
            placeholder="Buscar ejercicio…"
            className="w-full min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
          />
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5">
            {filtered.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => { setExId(ex.id); report(null); setRir(''); }}
                className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                  exId === ex.id
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                    : 'text-[var(--text-soft)] hover:bg-[var(--surface-hi)]'
                }`}
              >
                {ex.name}
                <span className="block text-[var(--muted)]">{ex.suggested ? 'Sugerido para empezar' : ex.known ? 'Con historial' : ex.inPlan ? 'En tu plan' : ''}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <NumberStepper
            label="Peso"
            value={kg}
            step={selectedEx?.step_kg ?? 2.5}
            min={0.25}
            max={400}
            unit="kg"
            onChange={setKg}
          />
          <NumberStepper label="Reps" value={reps} step={1} min={1} max={25} onChange={setReps} />
        </div>

        <label className="block text-sm">¿Cuántas más podías hacer?
          <select className="ml-2 bg-[var(--card)]" value={rir} onChange={e=>setRir(e.target.value)}>
            <option value="">No sé · estimar 1</option>
            {[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        {selectedEx && <div aria-live="polite" className="rounded-xl bg-[var(--surface)] p-3 text-sm">
          {selectedEx.name} · Máximo estimado ≈ {roundTo(epley(kg,reps,Number(rir || 1)),0.01).toLocaleString('es-CO')} kg
          <p className="text-xs text-[var(--muted)]">Es una referencia para calcular tus cargas. No tienes que levantar ese máximo.
          {selectedEx.known && ' Al guardar, esta será tu nueva referencia. Tu historial se conserva.'}</p>
        </div>}
        {(error || problem) && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {problem || error}
          </p>
        )}
        <Button disabled={!selectedEx} full size="lg" loading={saving} onClick={save}>
          Guardar marca
        </Button>
      </div>
    </BottomSheet>
  );
}
