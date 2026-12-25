'use client';
import { GOAL_PROFILES } from '@/config/constants';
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

export function SessionHeader({ session, doneSets, totalSets, onSelectDay }: SessionHeaderProps) {
  const home = session.items.length > 0 && session.items.every(i => i.home);
  const materials = home ? [...new Set(session.items.map(i=>i.home?.material).filter(Boolean))] : [];
  const ratio = totalSets > 0 ? doneSets / totalSets : 0;

  return (
    <header className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--muted)]">
            {COPY.session.week(session.week, session.weeks_total)}
            {home ? ' · En casa' : session.goal ? ` · ${GOAL_PROFILES[session.goal].label}` : ''}
          </p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text)]">
            {session.day_label}
          </h1>
        </div>
        <ProgressRing value={ratio} size={50} label={`${doneSets}/${totalSets}`} />
      </div>

      {home && <p className="text-sm text-[var(--text-soft)]">
        {session.items.length} ejercicios · {materials.join(' · ') || 'Sin equipos'}
      </p>}
      <div className="flex flex-wrap items-center gap-2">
        {!session.closed && session.status && <StatusPill status={session.status} />}
        {session.is_deload && (
          <span className="rounded-full border border-[var(--border-hi)] bg-[var(--secondary-soft)] px-3 py-1 text-xs font-medium text-[var(--tired)]">
            {COPY.session.deload}
          </span>
        )}
        {session.merged && (
          <span className="rounded-full border border-[var(--gold-border)] bg-[var(--gold-bg)] px-3 py-1 text-xs font-medium text-[var(--gold)]">
            Sesión unida
          </span>
        )}
        {session.retroactive && (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs text-[var(--muted)]">
            Registro sin celular
          </span>
        )}
        {session.extras.holiday && (
          <span className="rounded-full border border-[var(--gold-border)] bg-[var(--gold-bg)] px-3 py-1 text-xs font-medium text-[var(--gold)]">
            Festivo: {session.extras.holiday} · Revisa horario
          </span>
        )}
      </div>

      {session.sibling_days.length > 1 && onSelectDay && (
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-xs">
          {session.sibling_days.map((dk) => {
            const active = dk === session.day_key;
            const label = dk.endsWith('_am') ? 'Turno AM' : dk.endsWith('_pm') ? 'Turno PM' : dk;
            return (
              <button
                key={dk}
                type="button"
                onClick={() => onSelectDay(dk)}
                className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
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
