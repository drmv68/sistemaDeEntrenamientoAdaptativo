import type { HomeZone } from '@/engines/homeActivity';
import { MUSCLE_LABEL } from '@/config/muscles';

export const stages = {
  pending: { color: '#87929f', label: 'Pendiente' },
  active: { color: '#83c7ff', label: 'Movilidad o activación' },
  work: { color: '#90e6b6', label: 'Trabajo muscular' },
  goal: { color: '#0aaa62', label: 'Objetivo cumplido' },
};
export function HomeZoneDetail({ zone }: { zone: HomeZone }) {
  const { state, muscle, target, done, sources } = zone;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
        {Object.values(stages).map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <section key={muscle} className="rounded-2xl bg-[var(--surface)] p-3 text-sm">
        <div aria-live="polite">
          <h3 className="font-semibold">{MUSCLE_LABEL[muscle]}</h3>
          <p>{!target && !sources.length ? 'Sin tarea obligatoria esta semana' : stages[state].label}</p>
          {!!target && (
            <div className="mt-2">
              <div className="h-1.5 rounded-full bg-[var(--surface-hi)]">
                <div
                  className="h-full rounded-full"
                  style={{ background: stages[state].color, width: (100 * done) / target + '%' }}
                />
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {done} de {target} series del plan esta semana
              </p>
            </div>
          )}
        </div>
        {!!sources.length && (
          <details className="mt-1">
            <summary className="cursor-pointer py-3 font-medium text-[var(--accent)]">
              Ver actividad de la zona
            </summary>
            <ul className="space-y-2">
              {sources.map((s) => (
                <li key={s.name + s.unit}>
                  {s.name}
                  <p className="text-xs text-[var(--muted)]">
                    {s.sets} {s.sets === 1 ? 'serie' : 'series'} · {s.amount} {s.unit}
                    {s.perSide ? ' por lado' : ''}
                    {s.hard > 0 && ' · Con esfuerzo en ' + s.hard}
                    {s.easy > 0 && ' · Fácil en ' + s.easy}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
