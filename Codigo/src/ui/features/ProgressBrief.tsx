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
        <p>Registraste actividad en {covered} de {scheduled} turnos obligatorios previstos hasta hoy en este ciclo.</p>
        <div className="h-1.5 rounded-full bg-[var(--surface)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{width:100*covered/scheduled+'%'}}/>
        </div>
      </div>}
      <details className="text-xs leading-5 text-[var(--muted)]">
        <summary className="cursor-pointer py-2 text-[var(--accent)]">Cómo leer estas cifras</summary>
        <p>El resumen cuenta las series confirmadas desde el lunes {date(r.monday)}. Dos entrenamientos el mismo día son dos sesiones y un día activo. El mapa muscular sigue la semana del plan e incluye series en curso. La actividad por zona y los descansos usan los últimos 84 días, con ajustes por pausas.</p>
        <p>Una sesión parcial cuenta como asistencia. Los turnos unidos cuentan por separado para la constancia. Los opcionales no se exigen. On Fire y Cansado resumen los últimos {progress.streak.length} días, incluso si cambiaste de plan.</p>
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
  const feedback=series.feedback;
  const delta=prev ? Math.round((last.e1rm-prev.e1rm)*100)/100 : 0;
  const trend = analysis?.declining ? 'La fuerza estimada viene bajando. Revisa cómo descansaste esos días.'
    : analysis?.stable ? 'Tus últimas cuatro marcas son muy parecidas.'
    : analysis?.interval && analysis.interval.low > 0 ? 'Tu fuerza estimada viene subiendo.' : null;
  return <details className="rounded-xl bg-[var(--surface)] px-3 text-sm">
    <summary className="cursor-pointer py-3 font-medium">
      {prev ? delta===0 ? 'Igual que la marca anterior' :
        (delta>0?'+':'−')+number(Math.abs(delta))+' kg de fuerza estimada' : 'Tu primera referencia'}
    </summary>
    <div className="space-y-2 pb-3 text-xs leading-5 text-[var(--text-soft)]">
      {trend && <p className={analysis?.declining ? 'text-[var(--gold)]' : 'font-medium'}>{trend}</p>}
      {prev && <p>Del {date(prev.date)} al {date(last.date)} pasaste de {number(prev.e1rm)} a {number(last.e1rm)} kg
        {prev.e1rm>0 && <> ({delta>0?'+':''}{number(delta/prev.e1rm*100)} %)</>}.
        {delta<0 && ' Una sola bajada no define tu tendencia.'}</p>}
      {feedback && <div className="space-y-1">
        <p>El {date(feedback.last.date)} te propusimos {feedback.last.target} repeticiones con {number(feedback.last.kg)} kg. En tu serie más corta hiciste {feedback.last.done}.</p>
        {feedback.count>1 && <p>Alcanzaste la meta en {feedback.met} de tus últimas {feedback.count} sesiones comparables.
          {feedback.shortfall>0 && ' En promedio faltaron '+number(feedback.shortfall)+' repeticiones por sesión.'}</p>}
      </div>}
      <p>Mejor marca comparable · {number(best)} kg</p>
      {target ? <p>Para el {date(target.date)} estimamos un máximo de {number(target.e1rm)} kg si mantienes este ritmo. El peso de tus series se consulta en Hoy.</p> :
        <p>{series.pending ? 'Estamos esperando otra sesión comparable para confirmar el cambio de peso.' :
          (analysis?.count ?? 0)<4 ? 'Para proyectar necesitamos registros de al menos cuatro días distintos.' :
          'Registra otra sesión para actualizar tu pronóstico.'}</p>}
      {analysis && analysis.mae !== null && <details className="border-t border-[var(--border)]">
        <summary className="cursor-pointer py-2 text-[var(--accent)]">¿Qué tan cerca estuvo el pronóstico?</summary>
        <div className="space-y-2 text-[var(--muted)]">
          <p>Al revisar {analysis.count} días de este ejercicio, la diferencia media fue de <strong className="text-[var(--text)]">{number(analysis.mae)} kg</strong> en {analysis.comparisons} comparaciones de fuerza estimada.</p>
          <p>Simulamos cada día con sus datos anteriores.
            {analysis.baselineMae!=null && ' Repetir siempre la última marca habría dado un error medio de '+number(analysis.baselineMae)+' kg.'} {analysis.trend
            ? 'Para la siguiente estimación usamos tu tendencia.'
            : 'Tomamos como referencia la última marca completa.'} Esta diferencia se refiere al historial.</p>
          {analysis.bias != null && <p>{analysis.bias === 0 ? 'Los desvíos se compensaron en promedio.' :
            'En promedio, la estimación quedó ' + number(Math.abs(analysis.bias)) + ' kg por ' +
            (analysis.bias > 0 ? 'encima' : 'debajo') + ' de lo observado.'}</p>}
          {analysis.interval && <div className="space-y-1">
            <p className="font-medium text-[var(--text)]">Tendencia · Confianza {analysis.confidence.toLowerCase()}</p>
            <p>Cambio estimado en {analysis.interval.n} días con registro · {number(analysis.interval.slope)} kg por semana.</p>
            <p>Intervalo de confianza del 80 % · {number(analysis.interval.low)} a {number(analysis.interval.high)} kg por semana.</p>
            <p>{analysis.interval.low<=0 && analysis.interval.high>=0 ?
              'El intervalo incluye cero. Aún no hay una dirección clara.' :
              'Es el ritmo de cambio de tu fuerza estimada. El peso para entrenar está en Hoy.'}</p>
          </div>}
        </div>
      </details>}
    </div>
  </details>;
}
