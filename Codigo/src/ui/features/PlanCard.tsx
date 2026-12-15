'use client';
import { GOAL_PROFILES } from '@/config/constants';
import { COPY } from '@/config/copy';
import type { PlanCardDTO } from '@/types/contracts';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export interface PlanCardProps {
  plan: PlanCardDTO;
  loading?: boolean;
  footer?: React.ReactNode;
  onActivate: (planId: string) => void;
}

export function PlanCard({ plan, footer, loading = false, onActivate }: PlanCardProps) {
  return (
    <Card state={plan.active ? 'solid' : undefined} className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">{plan.title}</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">{plan.description}</p>
        </div>
        <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-soft)]">
          {plan.weeks_total} sem
        </span>
      </div>

      {plan.active ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--accent)]">
            ● {COPY.plans.active} · Semana {plan.current_week ?? 1}
          </span>
          {plan.goal && (
            <span className="rounded-full bg-[var(--secondary-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--secondary)]">
              {GOAL_PROFILES[plan.goal].label}
            </span>
          )}
        </div>
      ) : (
        <Button full variant="soft" loading={loading} onClick={() => onActivate(plan.id)}>
          {plan.finished ? 'Repetir programa' : COPY.plans.activate}
        </Button>
      )}
      {footer && <footer className="flex justify-end border-t border-[var(--border)]">{footer}</footer>}
    </Card>
  );
}
