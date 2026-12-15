'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import type { NutritionInsight } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { NumberStepper } from '@/ui/primitives/NumberStepper';

export interface NutritionCardProps {
  nutrition: NutritionInsight;
  lastKg: number;
  onLogWeight?: (kg: number) => void;
}

export function NutritionCard({ nutrition, lastKg, onLogWeight }: NutritionCardProps) {
  const [logging, setLogging] = useState(false);
  const [kg, setKg] = useState(lastKg);

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <SmartDisclosure
          title={COPY.progress.weight}
          trigger={
            <h2 className="text-sm font-semibold text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4">
              {COPY.progress.weight}
            </h2>
          }
          simple={() => <p>{nutrition.message}</p>}
          tech={() => (
            <p>
              Ritmo semanal: {nutrition.rate_kg_week ?? '—'} kg/sem · Ajuste sugerido:{' '}
              {nutrition.kcal_adjust > 0 ? `+${nutrition.kcal_adjust}` : nutrition.kcal_adjust} kcal/día
            </p>
          )}
        />
        {nutrition.rate_kg_week !== null && (
          <span className="text-xs font-semibold tabular-nums text-[var(--accent)]">
            {nutrition.rate_kg_week >= 0 ? `+${nutrition.rate_kg_week}` : nutrition.rate_kg_week} kg/sem
          </span>
        )}
      </div>

      <p className="text-xs text-[var(--muted)]">{nutrition.message}</p>

      {nutrition.weekly_avg.length > 0 && (
        <div className="flex items-end gap-2 pt-1">
          {nutrition.weekly_avg.slice(-6).map((w) => (
            <div
              key={w.week}
              className="flex-1 rounded-xl bg-[var(--surface)] p-2 text-center border border-[var(--border)]"
            >
              <p className="text-[10px] text-[var(--faint)]">S{w.week}</p>
              <p className="text-xs font-semibold tabular-nums text-[var(--text)]">{w.kg}</p>
            </div>
          ))}
        </div>
      )}

      {onLogWeight && !logging && (
        <Button
          variant="ghost"
          full
          onClick={() => {
            setKg(lastKg);
            setLogging(true);
          }}
        >
          {COPY.progress.logWeight}
        </Button>
      )}

      {onLogWeight && logging && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <NumberStepper value={kg} step={0.1} min={25} max={300} unit="kg" onChange={setKg} />
          <Button
            onClick={() => {
              onLogWeight(kg);
              setLogging(false);
            }}
          >
            Guardar
          </Button>
        </div>
      )}
    </Card>
  );
}
