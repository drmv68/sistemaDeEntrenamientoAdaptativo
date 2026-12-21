'use client';
import { ArrowLeftRight, CalendarPlus, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { calendarLink, downloadWeekIcs, loadCalendar, syncWeek } from '@/lib/googleCalendar';
import { useAccount } from '@/ui/Account';
import dynamic from 'next/dynamic';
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
};

type Day = { date: string; turns: Turn[]; free: boolean; movable: boolean };

export function Week() {
  const { rawId } = useAccount();
  const { data, refetch, error } = useApi<Day[]>('/api/plans?agenda');
  const [expandedTurn, setExpandedTurn] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ date: string; key: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  if (!data?.length) return error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null;

  return (
    <>
      <Card className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-[var(--text)]">Esta semana</h2>
            <p className="text-[11px] text-[var(--muted)]">Reorganiza turnos o agrega avisos 15 min antes</p>
          </div>
          <Button
            size="sm"
            variant="soft"
            onClick={() => {
              const ok = downloadWeekIcs(data, rawId);
              setMessage(
                ok
                  ? 'Archivo descargado (.ics). Ábrelo para añadir tus recordatorios 15 min antes en Google Calendar.'
                  : 'No hay sesiones activas esta semana.',
              );
            }}
          >
            <CalendarPlus size={14} />
            15 min (.ics)
          </Button>
        </div>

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
                        <a
                          className="inline-flex items-center gap-1 py-1 text-xs font-medium text-[var(--accent)] hover:underline"
                          target="_blank"
                          rel="noreferrer"
                          href={calendarLink(d.date, turn)}
                        >
                          <CalendarPlus size={12} /> Añadir este turno a Google Calendar ↗
                        </a>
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

        {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
          <Button
            variant="ghost"
            full
            size="sm"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setMessage('');
              try {
                await loadCalendar();
                await syncWeek(data);
                setMessage('Semana sincronizada en Google Calendar con aviso 15 min antes.');
              } catch (e) {
                setMessage(e instanceof Error ? e.message : 'No se pudo sincronizar Google Calendar.');
              } finally {
                setBusy(false);
              }
            }}
          >
            Sincronizar directo con Google Calendar (15 min)
          </Button>
        )}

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
          setMessage('Agenda actualizada.');
          void refetch();
        }}
      />}
    </>
  );
}
