import { StoryButton } from './StoryButton';
import type { SessionDTO } from '@/types/contracts';
import { Card } from '@/ui/primitives/Card';
import { StatusPill } from '@/ui/primitives/StatusPill';

export function resultText(data: NonNullable<SessionDTO['summary']>) {
  const pct = data.percent;
  if (pct === null)
    return data.baseline
      ? 'Sin referencia de la semana pasada. Guardamos este turno como base.'
      : 'Sin ejercicios de fuerza comparables con la semana pasada.';
  const sign = pct > 0 ? '↑ +' : pct < 0 ? '↓ ' : '';
  return (
    sign +
    pct.toLocaleString('es-CO', { maximumFractionDigits: 1 }) +
    ' % de fuerza estimada frente al mismo turno de la semana pasada'
  );
}

export function SessionSummary({ session, actions }: { session: SessionDTO; actions?: React.ReactNode }) {
  const data = session.summary;
  if (!data) return null;
  return (
    <Card state={session.status ?? 'solid'} className="space-y-3" role="status">
      <div className="flex items-center justify-between gap-1">
        <h2 className="text-base font-semibold">Entrenamiento completado</h2>
        {session.status && <StatusPill status={session.status} />}
      </div>
      <p className="text-sm text-zinc-300">
        {data.minutes && data.minutes + ' min · '}
        {data.sets} {data.sets === 1 ? 'serie' : 'series'} · {data.exercises}{' '}
        {data.exercises === 1 ? 'ejercicio' : 'ejercicios'}
      </p>
      <p className={data.percent !== null && data.percent > 0 ? 'text-emerald-300' : 'text-zinc-200'}>
        {resultText(data)}
      </p>
      {data.records?.map((n) => (
        <p className="text-sm text-amber-300" key={n}>
          ★ Mejor marca reciente · {n}
        </p>
      ))}
      <details className="text-xs leading-5 text-zinc-400">
        <summary>Cómo se calculó</summary>
        {data.matched > 0 && (
          <p>
            Promedio del cambio porcentual de la mejor serie de cada ejercicio en común ({data.matched})
            frente al {data.reference}. Estimación de Epley con carga y 1–12 repeticiones, sin sumar
            repeticiones en reserva.
          </p>
        )}
        <p>
          Duración entre primera y última serie. Sin porcentaje si faltan series comparables. Las marcas
          recientes usan hasta 12 muestras anteriores.
        </p>
      </details>
      {actions}
      <StoryButton
        session={session}
        key={JSON.stringify([session.date, session.day_key, session.status, data])}
      />
    </Card>
  );
}
