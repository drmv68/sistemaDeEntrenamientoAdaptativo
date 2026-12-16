'use client';
import { Check, Target } from 'lucide-react';
import { useState } from 'react';
import { GOAL_PROFILES } from '@/config/constants';
import type { PlanGoal } from '@/types/contracts';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';

export interface GoalPickerSheetProps {
  open: boolean;
  planTitle: string;
  isReset: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (goal: PlanGoal) => void;
}

const GOALS: PlanGoal[] = ['muscle', 'cut', 'strength', 'balance'];

export function GoalPickerSheet({
  open,
  planTitle,
  isReset,
  loading = false,
  onClose,
  onConfirm,
}: GoalPickerSheetProps) {
  const [goal, setGoal] = useState<PlanGoal>('muscle');

  return (
    <BottomSheet open={open} onClose={onClose} title={`¿Qué buscas con ${planTitle}?`}>
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          El motor adaptará tus repeticiones, series y descansos a este objetivo. Puedes cambiarlo después en
          el menú sin perder tu semana actual.
        </p>

        {isReset && (
          <div className="rounded-xl border border-[var(--gold-border)] bg-[var(--gold-bg)] p-3 text-xs text-[var(--gold)]">
            Al iniciar este programa, tu semana y agenda empiezan desde cero (Semana 1), pero conservamos tu
            historial de fuerza y lo aprendido sobre tu esfuerzo.
          </div>
        )}

        <div className="space-y-2">
          {GOALS.map((g) => {
            const active = goal === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGoal(g)}
                className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hi)]'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text)]">
                    <Target size={14} className={active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'} />
                    {GOAL_PROFILES[g].label}
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--muted)]">{GOAL_PROFILES[g].short}</p>
                </div>
                {active && (
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-text)]">
                    <Check size={12} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <Button full size="lg" loading={loading} onClick={() => onConfirm(goal)}>
          Iniciar programa
        </Button>
      </div>
    </BottomSheet>
  );
}
