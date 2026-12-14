'use client';
import { changeEvent, enabled, toggleTraining } from '@/lib/trainingAlerts';
import { useAccount } from '@/ui/Account';
import { useState, useSyncExternalStore } from 'react';
import { calendarLink, loadCalendar, syncWeek } from '@/lib/googleCalendar';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import { useApi } from '@/ui/hooks/useApi';
import { Card } from '@/ui/primitives/Card';
export type Turn = { key: string; label: string; exercises: string[] };
type Day = { date: string; turns: Turn[]; free: boolean; movable: boolean };
function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', listener);
  };
}

export function Week() {
  const { id } = useAccount();
  const active = useSyncExternalStore(
    subscribe,
    () => enabled(id),
    () => false,
  );
  const { data, refetch, error } = useApi<Day[]>('/api/plans?agenda');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function move(from: string, to: string) {
    if (!to || pendingCount() || !confirm('¿Mover todos los turnos del ' + from + ' al ' + to + '?')) return;
    const res = await api('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'edit', edit: { type: 'move_day', from, to } }),
    });
    setMessage(res.ok ? 'Calendario actualizado.' : res.error.message);
    if (res.ok) await refetch();
  }
  if (!data?.length) return error ? <p>{error}</p> : null;
  const options = data.filter((d) => d.free);
  return (
    <Card className="space-y-3 text-sm">
      <h2 className="font-semibold">Esta semana</h2>
      <div className="text-xs text-zinc-400">
        <button
          type="button"
          aria-pressed={active}
          className="min-h-11 rounded-xl bg-white/5 px-3 text-zinc-200 aria-pressed:bg-emerald-800"
          onClick={async () => {
            try {
              await toggleTraining(id);
              setMessage(
                active
                  ? 'Avisos de entrenamiento desactivados.'
                  : 'Avisos de entrenamiento activos en este dispositivo.',
              );
            } catch {
              setMessage('Revisa los permisos de notificaciones y almacenamiento del navegador.');
            }
          }}
        >
          {active ? '✓ Avisos de entrenamiento activos' : 'Activar avisos de entrenamiento'}
        </button>
        <p className="mt-2">
          15 min antes del turno de las 7 o las 17 h de Bogotá, con la app abierta y conexión.
        </p>
      </div>
      {data.map((d) => (
        <section key={d.date} className="border-t border-white/10 pt-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            {new Date(d.date + 'T12:00Z').toLocaleDateString('es-CO', {
              weekday: 'long',
              day: 'numeric',
              month: 'short',
              timeZone: 'UTC',
            })}
            {!d.turns.length && ' · Descanso'}
            {d.movable && options.length > 0 && (
              <select
                className="bg-zinc-900 p-2"
                aria-label={'Mover ' + d.date}
                value=""
                onChange={(e) => void move(d.date, e.target.value)}
              >
                <option value="">Mover a…</option>
                {options.map((o) => (
                  <option key={o.date}>{o.date}</option>
                ))}
              </select>
            )}
          </div>
          {d.turns.map((turn) => (
            <details key={turn.key} className="py-1">
              <summary>
                {turn.label} · {turn.exercises.length} ejercicios
              </summary>
              <a
                className="block py-3 text-xs text-emerald-300"
                target="_blank"
                rel="noreferrer"
                href={calendarLink(d.date, turn)}
              >
                Añadir a Google Calendar ↗
              </a>
              {turn.exercises.map((n, i) => (
                <p className="pl-4 text-xs leading-6 text-zinc-300" key={i}>
                  {n}
                </p>
              ))}
            </details>
          ))}
        </section>
      ))}
      {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
        <button
          disabled={busy}
          className="rounded-lg bg-white/5 p-3"
          onClick={async () => {
            setBusy(true);
            try {
              if (!ready) {
                await loadCalendar();
                setReady(true);
                setMessage(
                  'Se enviarán los turnos de esta semana y sus ejercicios a tu calendario principal. Horario sugerido de 7 a 8 y de 17 a 18, Bogotá. Al repetir se actualizan estos eventos.',
                );
              } else {
                await syncWeek(data);
                setMessage('Turnos enviados a Google Calendar.');
              }
            } catch {
              setMessage('No se completó la sincronización. Puedes reintentar sin duplicar turnos.');
            } finally {
              setBusy(false);
            }
          }}
        >
          {ready ? 'Confirmar y sincronizar esta semana' : 'Conectar Google Calendar'}
        </button>
      )}
      <p role="status">{message}</p>
    </Card>
  );
}
