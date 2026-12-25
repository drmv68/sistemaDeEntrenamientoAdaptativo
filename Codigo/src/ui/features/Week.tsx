'use client';
import { ArrowLeftRight, CalendarPlus, ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
const ReminderPanel = dynamic(() => import('./ReminderPanel'));
const ScheduleMoveSheet = dynamic(() => import('@/ui/features/ScheduleMoveSheet').then(m => m.ScheduleMoveSheet));
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export type Turn = {
  key: string;
  label: string;
  slot?: 'am' | 'pm';
  merged?: boolean;
  started?: boolean;
  retroactive_eligible?: boolean;
  exercises: string[];
  message?: { title: string; body: string; personal?: string };
  time?: string;
  originalDate?: string;
};

type Day = { date: string; turns: Turn[]; free: boolean; movable: boolean };

export function Week({ planId }: { planId?: string }) {
  const [showReminders, setShowReminders] = useState(false);
  const { data, refetch, error } = useApi<Day[]>('/api/plans?agenda');
  const [expandedTurn, setExpandedTurn] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ date: string; key: string; label: string } | null>(null);

  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!data?.length) return;
    const show = () => {
      if (window.location.hash !== '#avisos') return;
      setShowReminders(true);
      document.getElementById('avisos')?.scrollIntoView({block:'center'});
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, [data?.length]);

  if (!data?.length) return error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null;

  return (
    <>
      <Card className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-[var(--text)]">Esta semana</h2>
            <p className="text-[11px] text-[var(--muted)]">Toca un turno para ver sus ejercicios.</p>
          </div>
          <Button size="sm" variant="soft" id="avisos" aria-expanded={showReminders}
            onClick={() => {
              if (location.hash === '#avisos') history.replaceState(history.state, '', location.pathname + location.search);
              setShowReminders(v => !v);
            }}>
            <CalendarPlus size={14} /> {showReminders ? 'Cerrar avisos' : 'Avisos'}
          </Button>
        </div>
        {showReminders && <ReminderPanel planId={planId} />}

        <div className="divide-y divide-[var(--border)]">
          {data.map((d) => (
            <section key={d.date} className="py-2.5 first:pt-1 last:pb-0">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                <span className="font-medium capitalize text-[var(--text-soft)]">
                  {new Date(d.date + 'T12:00Z').toLocaleDateString('es-CO', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                    timeZone: 'UTC',
                  })}
                </span>
                {!d.turns.length && (
                  <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px]">Descanso</span>
                )}
              </div>

              {d.turns.map((turn) => {
                const uid = `${d.date}:${turn.key}`;
                const open = expandedTurn === uid;
                return (
                  <div key={turn.key} className="mt-1.5 rounded-xl bg-[var(--surface)] px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedTurn(open ? null : uid)}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-[var(--text)] cursor-pointer"
                      >
                        {open ? (
                          <ChevronUp size={14} className="shrink-0 text-[var(--muted)]" />
                        ) : (
                          <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" />
                        )}
                        <span className="truncate">
                          {turn.label} · {turn.exercises.length} ejercicios
                        </span>
                      </button>

                      {!turn.started && d.movable && (
                        <button
                          type="button"
                          onClick={() => setMoveTarget({ date: d.date, key: turn.key, label: turn.label })}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--card)] border border-[var(--border)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
                        >
                          <ArrowLeftRight size={11} />
                          Mover
                        </button>
                      )}
                      {turn.started && (
                        <span className="shrink-0 text-[10px] font-semibold text-[var(--accent)]">✓ Hecho</span>
                      )}
                    </div>

                    {open && (
                      <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-2">
                        {turn.exercises.map((n, i) => (
                          <p className="pl-2 text-xs leading-5 text-[var(--muted)]" key={i}>
                            {i + 1}. {n}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>

        {message && (
          <p role="status" className="text-xs text-[var(--accent)]">
            {message}
          </p>
        )}
      </Card>

      {moveTarget && <ScheduleMoveSheet
        open={Boolean(moveTarget)}
        fromDate={moveTarget?.date ?? ''}
        fromKey={moveTarget?.key ?? ''}
        fromLabel={moveTarget?.label ?? ''}
        onClose={() => setMoveTarget(null)}
        onMoved={() => {
          setShowReminders(false);
          setMessage('Turno movido. Si ya creaste avisos, actualiza tu calendario.');
          void refetch();
        }}
      />}
    </>
  );
}
