'use client';
import { CalendarDays, CalendarRange, Clock3, ChevronDown } from 'lucide-react';
import { useEffect, useState, useId, useMemo } from 'react';
import { api } from '@/lib/apiClient';
import { readPref, writePref } from '@/lib/clientPrefs';
import { downloadWeekIcs, loadCalendar, syncWeek, calendarLink } from '@/lib/googleCalendar';
import { defaultTimes, scheduledTurns, slotOf, type AgendaDay, type Schedule } from '@/lib/reminders';
import { useAccount } from '@/ui/Account';
import { Button } from '@/ui/primitives/Button';

const field =
  'min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 text-sm text-[var(--text)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] hover:border-[var(--accent-border)]';
const scopes = [
  ['plan', 'Plan', CalendarRange],
  ['week', 'Semana', CalendarDays],
  ['turn', 'Jornada', Clock3],
] as const;
const format = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const short = (date: string) => format.format(new Date(date + 'T12:00Z'));

export default function ReminderPanel({ planId }: { planId?: string }) {
  const { id } = useAccount();
  const group = useId();
  const key = 'gym.reminders:' + id + ':' + encodeURIComponent(planId ?? '');
  const [schedule, setSchedule] = useState<Schedule>(() => readPref<Schedule>(key) ?? {});
  const [days, setDays] = useState<AgendaDay[] | null>(null);
  const [scope, setScope] = useState('plan');
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [now] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    void api<AgendaDay[]>('/api/plans?agenda&full', { signal: controller.signal }).then((r) => {
      if (controller.signal.aborted) return;
      if (r.ok) setDays(r.data);
      else setMessage(r.error.message);
    });
    return () => controller.abort();
  }, []);
  const turns = useMemo(() => (days ? scheduledTurns(days, schedule) : []), [days, schedule]);
  if (!days) return <p role="status">{message || 'Preparando tus turnos…'}</p>;
  if (!turns.length) return <p>No quedan turnos pendientes en este plan.</p>;
  const weeks = [...new Set(turns.map((t) => t.week))];
  const next = turns.find((t) => t.at > now) ?? turns[0]!;
  const selected = chosen || (scope === 'turn' ? next.id : next.week);
  const list = turns.filter((t) => scope === 'plan' || (scope === 'week' ? t.week : t.id) === selected);
  const future = list.filter((t) => t.at > now);
  const first = future[0];
  const single = scope === 'turn' ? list[0] : undefined;

  function change(name: string, value: string) {
    const updated = { ...schedule };
    if (value) updated[name] = value;
    else delete updated[name];
    setSchedule(updated);
    setMessage(
      writePref(key, updated)
        ? 'Hora guardada aquí. Actualiza tu calendario para aplicar el cambio.'
        : 'El cambio solo durará mientras esté abierta esta vista.',
    );
  }

  async function send(google: boolean) {
    const agenda = future.filter((t) => t.at > Date.now()).map((t) => ({ date: t.date, turns: [t.turn] }));
    if (!agenda.length) return setMessage('Esa hora ya pasó. Elige otra.');
    setBusy(true);
    setMessage('');
    try {
      if (google) {
        await loadCalendar();
        await syncWeek(agenda);
        setMessage('Avisos guardados en Google Calendar.');
      } else {
        downloadWeekIcs(agenda, id);
        setMessage(
          'Abre el archivo en tu calendario y revisa los avisos antes de guardar. Importar dos veces puede duplicarlos.',
        );
      }
    } catch {
      setMessage(
        'No se pudo completar la sincronización. Puedes reintentar con Google o descargar el calendario.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Avisos de entrenamiento" className="rounded-xl bg-[var(--surface)] p-3 text-xs">
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <fieldset>
          <legend className="mb-2 font-medium">¿Qué quieres recordar?</legend>
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[var(--surface-inset)] p-1">
            {scopes.map(([key, label, Icon]) => (
              <label className="relative min-w-0 cursor-pointer" key={key}>
                <input
                  className="peer sr-only"
                  type="radio"
                  name={group}
                  value={key}
                  checked={scope === key}
                  onChange={() => {
                    setScope(key);
                    setChosen('');
                    setMessage('');
                  }}
                />
                <span className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-transparent text-[11px] text-[var(--muted)] transition-colors hover:bg-[var(--surface)] peer-checked:border-[var(--accent-border)] peer-checked:bg-[var(--accent-soft)] peer-checked:font-semibold peer-checked:text-[var(--accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--accent)]">
                  <Icon size={16} aria-hidden />
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {scope === 'plan' ? (
          <p className="text-[var(--muted)]">Todos los turnos que quedan en tu plan.</p>
        ) : (
          <div className="relative">
            <select
              aria-label={single ? 'Jornada' : 'Semana'}
              className={field + ' appearance-none truncate pr-8'}
              value={selected}
              onChange={(e) => {
                setChosen(e.target.value);
                setMessage('');
              }}
            >
              {scope === 'week'
                ? weeks.map((w) => (
                    <option key={w} value={w}>
                      Semana del {short(w)}
                    </option>
                  ))
                : turns.map((t) => (
                    <option key={t.id} value={t.id}>
                      {short(t.date)} · {t.turn.label}
                    </option>
                  ))}
            </select>
            <ChevronDown
              aria-hidden
              size={15}
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[var(--accent)]"
            />
          </div>
        )}
        <p className="font-medium">Hora Colombia</p>
        <div className="flex gap-2">
          {(['am', 'pm'] as const).map((slot) => {
            if (!list.some((t) => slotOf(t.turn) === slot)) return null;
            const name = single?.id ?? (scope === 'week' ? selected + '/' + slot : slot);
            const value = single?.turn.time ?? schedule[name] ?? schedule[slot] ?? defaultTimes[slot];
            return (
              <div key={name} className="min-w-0 flex-1">
                <label>
                  {slot === 'am' ? 'Mañana' : 'Tarde'}
                  <input
                    className={field}
                    type="time"
                    value={value}
                    onChange={(e) => change(name, e.target.value)}
                  />
                </label>
                {schedule[name] && (
                  <button
                    type="button"
                    className="min-h-10 text-[var(--accent)]"
                    onClick={() => change(name, '')}
                  >
                    Restablecer
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {scope !== 'turn' &&
          list.some(
            (t) =>
              t.turn.time !==
              (schedule[scope === 'week' ? selected + '/' + slotOf(t.turn) : slotOf(t.turn)] ??
                schedule[slotOf(t.turn)] ??
                defaultTimes[slotOf(t.turn)]),
          ) && (
            <p className="text-[var(--muted)]">
              Conservamos tus horarios personalizados. Revísalos en la agenda.
            </p>
          )}
        {first ? (
          <>
            <details>
              <summary className="min-h-10 cursor-pointer font-medium">
                {future.length} {future.length === 1 ? 'aviso' : 'avisos'} · Ver agenda
              </summary>
              <p className="my-2">
                {first.turn.message?.title} · {first.turn.message?.body}
              </p>
              <div className="max-h-44 overflow-auto">
                {future.map((t) => (
                  <p key={t.id} className="py-1">
                    {short(t.date)} · {t.turn.time} · {t.turn.label}
                  </p>
                ))}
              </div>
            </details>
            {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
              <Button full loading={busy} onClick={() => void send(true)}>
                Guardar en Google Calendar
              </Button>
            )}
            <Button full variant="soft" onClick={() => void send(false)}>
              Descargar avisos (.ics)
            </Button>
            {single && (
              <a
                className="block py-2 text-[var(--accent)]"
                href={calendarLink(single.date, single.turn)}
                target="_blank"
                rel="noreferrer"
              >
                Abrir en Google y elegir la alerta ↗
              </a>
            )}
            <p className="text-[var(--muted)]">
              Tu calendario enviará los avisos aunque cierres la app. Si mueves turnos, vuelve a sincronizar.
              Solo se incluyen horas futuras.
            </p>
          </>
        ) : (
          <p>La hora ya pasó. Elige otra hora para recibir el aviso.</p>
        )}
      </fieldset>
      {message && (
        <p className="mt-2 text-[var(--accent)]" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
