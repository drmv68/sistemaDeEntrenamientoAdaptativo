import Link from 'next/link';
import type { RestCoach } from '@/engines/weekReview';
import { Card } from '@/ui/primitives/Card';

export function RestCoachCard({coach}:{coach:RestCoach}) {
  const {review:r,next} = coach;
  return <div className="space-y-4">
    <Card className="space-y-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent)]">Esta semana</p>
      <h1 className="font-display text-2xl font-semibold">Hoy toca descansar</h1>
      {r.sessions ? <>
        <p className="tabular-nums">{r.sessions} {r.sessions===1?'sesión':'sesiones'} · {r.sets} series · {r.exercises} ejercicios</p>
        <div className="grid grid-cols-7 gap-2 text-center text-xs">
          {r.daily.map((n,i)=><div key={i}>
            <div className="mb-2 flex h-10 items-end rounded-md bg-[var(--surface)]">
              <div className="w-full rounded-md bg-[var(--accent)]" style={{height:n/Math.max(1,...r.daily)*100+'%'}}/>
            </div>
            <span aria-label={n+' series'}>{['L','M','X','J','V','S','D'][i]} · {n||'–'}</span>
          </div>)}
        </div>
        {r.timed>0 && <p className="text-xs text-[var(--muted)]">≈ {r.minutes} min en {r.timed} de {r.sessions} sesiones con horario registrado.</p>}
        {r.comparisons?.[0] && <p className="text-sm">Serie más corta frente a la semana pasada · {r.comparisons[0]}</p>}
        {r.win && <p className="text-sm">{r.win}</p>}
        {r.caution && <p className="text-sm text-[var(--gold)]">{r.caution}</p>}
      </> : <p className="text-sm">Al cerrar tu primera sesión de la semana verás aquí tus series y tu avance.</p>}
      <Link href="/progreso" className="inline-block py-2 text-sm font-semibold text-[var(--accent)]">Ver mi evolución →</Link>
    </Card>
    <Card className="space-y-3">
      <h2 className="text-sm font-semibold">Próximo entrenamiento</h2>
      {next ? <>
        <p className="font-semibold">{next.label} · {next.date.slice(8)}/{next.date.slice(5,7)} {next.optional && '· Opcional'}</p>
        <p className="text-sm">{next.focus}</p>
        <details>
          <summary className="cursor-pointer py-2 text-sm text-[var(--accent)]">{next.exercises.length} ejercicios · ≈ {next.minutes} min</summary>
          <ol className="list-decimal space-y-1 pl-5 text-sm">{next.exercises.map((name,i)=><li key={i}>{name}</li>)}</ol>
          <p className="mt-2 text-xs text-[var(--muted)]">Estimación según tus series y descansos. Ajustaremos la propuesta según cómo llegues ese día.</p>
        </details>
      </> : <p className="text-sm">No hay más turnos previstos en los próximos 14 días de este ciclo.</p>}
      <Link href="/planes" className="inline-block py-2 text-sm text-[var(--accent)]">Ver agenda →</Link>
    </Card>
  </div>;
}
