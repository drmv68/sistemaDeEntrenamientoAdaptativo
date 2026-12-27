'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';
import { readPref, writePref } from '@/lib/clientPrefs';
import { downloadWeekIcs, loadCalendar, syncWeek, calendarLink } from '@/lib/googleCalendar';
import { defaultTimes, scheduledTurns, slotOf, type AgendaDay, type Schedule } from '@/lib/reminders';
import { useAccount } from '@/ui/Account';
import { Button } from '@/ui/primitives/Button';

const field = 'min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 text-sm';
const format = new Intl.DateTimeFormat('es-CO', {day:'numeric', month:'short', timeZone:'UTC'});
const short = (date: string) => format.format(new Date(date + 'T12:00Z'));

export default function ReminderPanel({ planId }: {planId?: string}) {
  const { id } = useAccount();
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
    void api<AgendaDay[]>('/api/plans?agenda&full', {signal:controller.signal}).then(r => {
      if (controller.signal.aborted) return;
      if (r.ok) setDays(r.data);
      else setMessage(r.error.message);
    });
    return () => controller.abort();
  }, []);
  if (!days) return <p role="status">{message || 'Preparando tus turnos…'}</p>;
  const turns = scheduledTurns(days, schedule);
  if (!turns.length) return <p>No quedan turnos pendientes en este plan.</p>;
  const weeks = [...new Set(turns.map(t => t.week))];
  const next = turns.find(t => t.at > now) ?? turns[0]!;
  const selected = chosen || (scope === 'turn' ? next.id : next.week);
  const list = turns.filter(t => scope === 'plan' || (scope === 'week' ? t.week : t.id) === selected);
  const future = list.filter(t => t.at > now);
  const first = future[0];
  const single = scope === 'turn' ? list[0] : undefined;

  function change(name: string, value: string) {
    const updated = {...schedule};
    if (value) updated[name] = value;
    else delete updated[name];
    setSchedule(updated);
    setMessage(writePref(key, updated) ? 'Hora guardada aquí. Actualiza tu calendario para aplicar el cambio.' : 'El cambio solo durará mientras esté abierta esta vista.');
  }

  async function send(google: boolean) {
    const agenda = future.filter(t => t.at > Date.now()).map(t => ({date:t.date, turns:[t.turn]}));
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
        setMessage('Abre el archivo en tu calendario y revisa los avisos antes de guardar. Importar dos veces puede duplicarlos.');
      }
    } catch {
      setMessage('No se pudo completar la sincronización. Puedes reintentar con Google o descargar el calendario.');
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Avisos de entrenamiento" className="rounded-xl bg-[var(--surface)] p-3 text-xs">
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <p>Preparamos los avisos según tus turnos. Revisa y guarda una vez.</p>
      <label className="block">¿Qué quieres recordar?
        <select className={field} value={scope} onChange={e => {setScope(e.target.value); setChosen(''); setMessage('');}}>
          <option value="week">Una semana</option>
          <option value="plan">Todo lo que queda del plan</option>
          <option value="turn">Una jornada</option>
        </select>
      </label>
      {scope !== 'plan' && <select aria-label={single ? 'Jornada' : 'Semana'} className={field} value={selected}
        onChange={e => {setChosen(e.target.value); setMessage('');}}>
        {scope === 'week' ? weeks.map(w => <option key={w} value={w}>Semana del {short(w)}</option>) :
          turns.map(t => <option key={t.id} value={t.id}>{short(t.date)} · {t.turn.label}</option>)}
      </select>}
      <div className="flex gap-2">
        {(['am','pm'] as const).map(slot => {
          if (single && slot !== slotOf(single.turn)) return null;
          const name = single?.id ?? (scope === 'week' ? selected + '/' + slot : slot);
          const value = single?.turn.time ?? schedule[name] ?? schedule[slot] ?? defaultTimes[slot];
          return <div key={name} className="min-w-0 flex-1">
            <label>{slot === 'am' ? 'Mañana' : 'Tarde'} · Bogotá
              <input className={field} type="time" value={value} onChange={e => change(name, e.target.value)}/>
            </label>
            {schedule[name] && <button type="button" className="min-h-10 text-[var(--accent)]" onClick={() => change(name,'')}>Restablecer</button>}
          </div>;
        })}
      </div>
      <p className="text-[var(--muted)]">La hora de una jornada tiene prioridad sobre la semana y la del plan. Se guarda en este dispositivo.</p>
      {first ? <>
        <details>
          <summary className="min-h-10 cursor-pointer font-medium">{future.length} avisos · Ver agenda</summary>
          <p className="my-2">{first.turn.message?.title} · {first.turn.message?.body}</p>
          <div className="max-h-44 overflow-auto">
            {future.map(t => <p key={t.id} className="py-1">{short(t.date)} · {t.turn.time} · {t.turn.label}</p>)}
          </div>
        </details>
        {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && <Button full loading={busy} onClick={() => void send(true)}>Guardar en Google Calendar</Button>}
        <Button full variant="soft" onClick={() => void send(false)}>Guardar avisos con un archivo (.ics)</Button>
        {single && <a className="block py-2 text-[var(--accent)]" href={calendarLink(single.date,single.turn)} target="_blank" rel="noreferrer">Abrir en Google y elegir la alerta ↗</a>}
        <p className="text-[var(--muted)]">Tu calendario enviará los avisos aunque cierres la app. Si mueves turnos, vuelve a sincronizar. Solo se incluyen horas futuras.</p>
      </> : <p>La hora ya pasó. Elige otra hora para recibir el aviso.</p>}
    </fieldset>
    {message && <p className="mt-2 text-[var(--accent)]" role="status">{message}</p>}
  </section>;
}
