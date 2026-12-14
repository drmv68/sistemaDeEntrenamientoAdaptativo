import { COPY } from '@/config/copy';
import type { Readiness } from '@/types/contracts';
import { STATE_COLOR } from '@/ui/tokens/theme';

export interface StatusPillProps {
  status: Readiness | 'rest';
}

export function StatusPill({ status }: StatusPillProps) {
  const color = STATE_COLOR[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border"
      style={{
        color: status === 'rest' ? '#A1A1AA' : color,
        borderColor: `${color}44`,
        backgroundColor: `${color}1A`,
      }}
    >
      {COPY.status[status]}
    </span>
  );
}
