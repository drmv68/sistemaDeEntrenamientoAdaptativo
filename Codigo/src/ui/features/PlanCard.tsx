'use client';
import { COPY } from '@/config/copy';
import type { PlanCardDTO } from '@/types/contracts';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export interface PlanCardProps {
  plan: PlanCardDTO;
  loading?: boolean;
  onActivate: (planId: string) => void;
}

export function PlanCard({ plan, loading = false, onActivate }: PlanCardProps) {
  return (
    <Card state={plan.active ? 'solid' : undefined} className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{plan.title}</h2>
          <p className="mt-0.5 text-xs text-[#A1A1AA]">{plan.description}</p>
        </div>
        <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] tabular-nums text-[#E4E4E7]">
          {plan.weeks_total} sem
        </span>
      </div>

      {plan.active ? (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#10B981]">
            ● {COPY.plans.active} · Semana {plan.current_week ?? 1}
          </span>
          <span className="text-[#71717A]">{COPY.plans.keepStrength}</span>
        </div>
      ) : (
        <Button full variant="ghost" loading={loading} onClick={() => onActivate(plan.id)}>
          {plan.finished ? 'Repetir programa' : COPY.plans.activate}
        </Button>
      )}
    </Card>
  );
}
