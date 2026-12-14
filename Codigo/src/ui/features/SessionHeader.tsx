'use client';
import { COPY } from '@/config/copy';
import type { SessionDTO } from '@/types/contracts';
import { ProgressRing } from '@/ui/primitives/ProgressRing';
import { StatusPill } from '@/ui/primitives/StatusPill';

export interface SessionHeaderProps {
  session: SessionDTO;
  doneSets: number;
  totalSets: number;
  onSelectDay?: (dayKey: string) => void;
}

export function SessionHeader({
  session,
  doneSets,
  totalSets,
  onSelectDay,
}: SessionHeaderProps) {
  const ratio = totalSets > 0 ? doneSets / totalSets : 0;

  return (
    <header className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#A1A1AA]">
            {COPY.session.week(session.week, session.weeks_total)}
          </p>
          <h1 className="text-xl font-semibold tracking-tight">{session.day_label}</h1>
        </div>
        <ProgressRing value={ratio} size={48} label={`${doneSets}/${totalSets}`} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {session.status && <StatusPill status={session.status} />}
        {session.is_deload && (
          <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1 text-xs text-[#C4B5FD]">
            {COPY.session.deload}
          </span>
        )}
        {session.extras.hot && (
          <span className="rounded-full border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-1 text-xs text-[#FCD34D]">
            {COPY.session.hot}
          </span>
        )}
        {session.extras.holiday && (
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-[#E4E4E7]">
            Festivo: {session.extras.holiday}
          </span>
        )}
      </div>

      {session.sibling_days.length > 1 && onSelectDay && (
        <div className="inline-flex rounded-xl border border-white/[0.07] bg-[#121216] p-1">
          {session.sibling_days.map((dk) => {
            const active = dk === session.day_key;
            const label = dk.endsWith('_am') ? 'Turno AM' : dk.endsWith('_pm') ? 'Turno PM' : dk;
            return (
              <button
                key={dk}
                type="button"
                onClick={() => onSelectDay(dk)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                  active ? 'bg-[#10B981]/20 text-[#10B981]' : 'text-[#A1A1AA]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
