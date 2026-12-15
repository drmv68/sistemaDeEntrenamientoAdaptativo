import { COPY } from '@/config/copy';
import type { Readiness } from '@/types/contracts';

export interface StatusPillProps {
  status: Readiness | 'rest';
}

const STYLE_MAP: Record<Readiness | 'rest', string> = {
  fire: 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]',
  solid: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]',
  tired: 'border-[var(--border-hi)] bg-[var(--secondary-soft)] text-[var(--tired)]',
  rest: 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]',
};

export function StatusPill({ status }: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border ${STYLE_MAP[status]}`}
    >
      {COPY.status[status]}
    </span>
  );
}
