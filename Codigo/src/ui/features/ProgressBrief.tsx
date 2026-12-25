import type { ProgressDTO, StrengthSeries } from '@/types/contracts';

const number = (v:number) => v.toLocaleString('es-CO',{maximumFractionDigits:2});
const date = (d:string) => d.split('-').reverse().join('/');

export function ProgressBrief({progress}:{progress:ProgressDTO}) {
  const r=progress.review;
  if (!r) return null;
  const {scheduled,covered}=r;
  return <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm">
    <summary className="cursor-pointer py-4 font-semibold">
      Esta semana · {r.sessions ? r.days+(r.days===1?' día · ':' días · ')+r.sets+(r.sets===1?' serie':' series') : 'Aún sin sesiones cerradas'}
    </summary>
    <div className="space-y-3 pb-4">
      {r.caution && <p className="text-[var(--gold)]">{r.caution}</p>}
      {r.win && <p>{r.win}</p>}
      {r.comparisons?.length && <div className="space-y-1 text-sm">
        <p className="font-semibold">En casa · Semana pasada → esta semana</p>
        <p className="text-xs text-[var(--muted)]">La serie más corta de cada última sesión, con la misma variante, ritmo y número de series.</p>
        {r.comparisons.map((line,i)=><p className="tabular-nums" key={i}>{line}</p>)}
      </div>}
      {r.sessions>0 && <p>{r.sessions} {r.sessions===1?'sesión cerrada':'sesiones cerradas'} · {r.exercises} {r.exercises===1?'ejercicio':'ejercicios distintos'}
        {r.timed>0 && <> · ≈ {r.minutes} min en {r.timed} {r.timed===1?'sesión':'sesiones'} con horario</>}</p>}
      {scheduled>0 && <div className="space-y-2">
        <p>Completaste {covered} de {scheduled} turnos obligatorios previstos hasta hoy en este ciclo.</p>
        <div className="h-1.5 rounded-full bg-[var(--surface)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{width:100*covered/scheduled+'%'}}/>
        </div>
      </div>}
      <details className="text-xs leading-5 text-[var(--muted)]">
        <summary className="cursor-pointer py-2 text-[var(--accent)]">Cómo leer estas cifras</summary>
        <p>El resumen cuenta las series confirmadas desde el lunes {date(r.monday)}. Dos entrenamientos el mismo día son dos sesiones y un día activo. El mapa muscular sigue la semana del plan e incluye series en curso.</p>
        <p>Los turnos unidos cuentan por separado para la constancia. Los opcionales no se exigen. On Fire y Cansado resumen los últimos {progress.streak.length} días, incluso si cambiaste de plan.</p>
      </details>
    </div>
  </details>;
}

export function StrengthBrief({series}:{series:StrengthSeries}) {
  const last=series.points.at(-1);
  if (!last) return null;
  const prev=series.points.at(-2);
  const best=Math.max(...series.points.map(p=>p.e1rm));
  const target=series.projection.at(-1);
  const analysis=series.analysis;
  const delta=prev ? last.e1rm-prev.e1rm : 0;
  return <details className="rounded-xl bg-[var(--surface)] px-3 text-sm">
    <summary className="cursor-pointer py-3 font-medium">
      {prev ? delta===0 ? 'Igual que la marca anterior' :
        (delta>0?'+':'−')+number(Math.abs(delta))+' kg de fuerza estimada' : 'Tu primera referencia'}
    </summary>
    <div className="space-y-2 pb-3 text-xs leading-5">
      {prev && <p>Del {date(prev.date)} al {date(last.date)} pasaste de {number(prev.e1rm)} a {number(last.e1rm)} kg
        {prev.e1rm>0 && <> ({delta>0?'+':''}{number(delta/prev.e1rm*100)} %)</>}.
        {delta<0 && ' Una sola bajada no define tu tendencia.'}</p>}
      <p>Mejor estimación del historial visible · {number(best)} kg</p>
      {target ? <p>Para el {date(target.date)} estimamos un máximo de {number(target.e1rm)} kg si mantienes este ritmo. El peso de tus series se consulta en Hoy.</p> :
        <p>{series.pending ? 'Estamos esperando otra sesión comparable para confirmar el cambio de peso.' :
          (analysis?.count ?? 0)<4 ? 'Para proyectar necesitamos registros de al menos cuatro días distintos.' :
          'Registra otra sesión para actualizar tu pronóstico.'}</p>}
      {analysis?.interval && <details>
        <summary className="cursor-pointer py-2 text-[var(--accent)]">Ver tendencia estadística</summary>
        <p>Cambio semanal estimado en los últimos {analysis.interval.n} días con registro · {number(analysis.interval.slope)} kg/semana.</p>
        <p>Intervalo de confianza del 80 % para la pendiente · {number(analysis.interval.low)} a {number(analysis.interval.high)} kg/semana.</p>
        <p>{analysis.interval.low<=0 && analysis.interval.high>=0 ?
          'El intervalo incluye cero. Aún no hay una dirección clara.' :
          'El intervalo describe la tendencia de las estimaciones, no el peso de tu próxima sesión.'}</p>
      </details>}
    </div>
  </details>;
}
