'use client';
import { completion } from '@/lib/sessionCompletion';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { E1RM_REP_CAP, EPLEY_LINEAR } from '@/config/constants';
import { useState } from 'react';
import type { SessionDTO } from '@/types/contracts';
import { Card } from '@/ui/primitives/Card';
import { StatusPill } from '@/ui/primitives/StatusPill';
import { StoryButton } from './StoryButton';

export function resultText(data: NonNullable<SessionDTO['summary']>) {
  const pct = data.percent;
  if (pct === null)
    return data.baseline
      ? 'Primera sesión de este turno. Guardamos este turno como base.'
      : 'Sin ejercicios de fuerza comparables con el turno anterior.';
  const sign = pct > 0 ? '↑ +' : pct < 0 ? '↓ ' : '';
  return (
    sign +
    pct.toLocaleString('es-CO', { maximumFractionDigits: 1 }) +
    ' % de fuerza estimada frente al turno anterior del mismo tipo'
  );
}

// Se explica la prescripción guardada de hoy. La siguiente sesión puede tener otro objetivo.
function watchResult(session: SessionDTO) {
  const items = session.items.filter((i) => i.done.some((s) => s.source === 'watch' && s.confirmed));
  if (!items.length) return null;
  const synced = items.flatMap((i) => i.done.filter((s) => s.source === 'watch' && s.confirmed));
  const recovered = synced.filter(
    (s) => s.recovery && (s.recovery.s30 || s.recovery.s60 || s.recovery.s90),
  ).length;
  const item =
    items.find((i) => i.prediction.action === 'cut_pain') ??
    items.find((i) => i.prediction.action === 'up') ??
    items.find((i) => i.prediction.action === 'deload') ??
    items[0]!;
  const reason = item.prediction.reason_simple
    .replace(/\. ([A-ZÁÉÍÓÚ])/g, (_, letter: string) => ', ' + letter.toLowerCase())
    .replace(/\.$/, '');
  return (
    <div className="space-y-1 rounded-xl bg-[var(--surface)] p-3 text-xs leading-5 text-[var(--text-soft)]">
      <p>
        {synced.length} {synced.length === 1 ? 'serie sincronizada' : 'series sincronizadas'} con el reloj
      </p>
      <p>
        Recuperación cardíaca ·{' '}
        {recovered
          ? 'Procesada en ' +
            recovered +
            ' de ' +
            synced.length +
            (synced.length === 1 ? ' serie' : ' series')
          : 'Pendiente de pulso suficiente'}
      </p>
      <p>
        Objetivo de hoy · {item.name} · {reason}.
      </p>
    </div>
  );
}

export function SessionSummary({ session, actions }: { session: SessionDTO; actions?: React.ReactNode }) {
  const [showCalc, setShowCalc] = useState(false);
  const data = session.summary;
  const progress = completion(session);
  if (!data) return null;
  return (
    <Card state={session.status ?? 'solid'} className="space-y-3" role="status">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-[var(--text)]">{progress.title}</h2>
        {session.status && <span className="shrink-0"><StatusPill status={session.status} /></span>}
      </div>
      <p className="text-sm text-[var(--text-soft)]">
        {data.minutes ? `${data.duration_source === 'measured' ? '' : '≈'}${data.minutes} min${data.duration_source === 'clamped' ? ' (cierre tardío)' : ''} · ` : ''}
        {progress.label}
        <span className={progress.missing ? 'block text-xs text-[var(--muted)]' : ''}>
          {!progress.missing && ' · '}{data.exercises} {data.exercises === 1 ? 'ejercicio' : 'ejercicios'}
          {progress.missing > 0 && ' con registro'}
        </span>
      </p>
      <p
        className={
          data.percent !== null && data.percent > 0
            ? 'text-sm font-medium text-[var(--accent)]'
            : 'text-sm text-[var(--text-soft)]'
        }
      >
        {session.items.length > 0 && session.items.every(i=>i.home)
          ? session.retroactive ? 'Sesión en casa guardada en el historial.'
          : 'Guardamos lo que hiciste por movimiento. Puedes comparar tus marcas en Progreso.'
          : resultText(data)}
      </p>
      {watchResult(session)}
      {data.records?.map((n) => (
        <p
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gold-border)] bg-[var(--gold-bg)] px-3 py-1 text-xs font-semibold text-[var(--gold)]"
          key={n}
        >
          <Sparkles size={13} /> Mejor marca reciente · {n}
        </p>
      ))}
      <div>
        <button
          type="button"
          onClick={() => setShowCalc((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
        >
          <span>Cómo se calculó</span>
          {showCalc ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {showCalc && (
          <div className="mt-2 space-y-1.5 rounded-xl bg-[var(--surface)] p-3 text-xs leading-5 text-[var(--muted)]">
            {progress.missing > 0 && <p>Registraste {progress.done} de {progress.total} series previstas. El porcentaje mide cuántas hiciste.</p>}
            {data.matched > 0 && (
              <p>
                Mediana del cambio porcentual de la mejor serie de cada ejercicio en común ({data.matched})
                frente al {data.reference}. Estimación de Epley con carga y hasta {E1RM_REP_CAP} repeticiones.
                A partir de {EPLEY_LINEAR}, cada repetición adicional cuenta un poco menos.
              </p>
            )}
            <p>
              La duración llega hasta el cierre. Si falta el inicio, estimamos 45 s para la primera serie. Si el cierre tarda más de 20 min, contamos solo un minuto tras la última serie. Las marcas recientes
              comparan hasta 12 sesiones previas.
            </p>
          </div>
        )}
      </div>
      {actions}
      <StoryButton
        session={session}
        key={JSON.stringify([session.date, session.day_key, session.status, data])}
      />
    </Card>
  );
}
