import { MUSCLE_LABEL } from '@/config/muscles';
import type { MuscleVolume } from '@/types/contracts';

const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
export function GymZoneDetail({ zone, light }: { zone: MuscleVolume; light: boolean }) {
  const { muscle, fractional, target_min: min, target_max: max, sources = [] } = zone;
  const last =
    zone.lastWorked &&
    new Date(zone.lastWorked + 'T12:00Z').toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const color = zone.alert === 'high' ? 'var(--gold)' : light ? '#be399d' : 'var(--accent)';
  return (
    <section className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm">
      <div aria-live="polite" className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{MUSCLE_LABEL[muscle]}</h3>
        <span className="text-xs tabular-nums text-[var(--muted)]">
          <strong className="text-[var(--text)]">{fmt.format(fractional)}</strong> / {min}–{max} series
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-inset)]">
        <div
          className="h-full rounded-full motion-safe:transition-[width]"
          style={{ width: 100 * zone.heat + '%', background: color }}
        />
      </div>
      {sources.length ? (
        <details>
          <summary className="cursor-pointer py-3 font-medium text-[var(--accent)]">
            Ver actividad de la zona
          </summary>
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            {fractional < min
              ? 'Todavía estás por debajo del rango semanal.'
              : fractional > max
                ? 'Ya superaste el rango semanal.'
                : 'Estás dentro del rango semanal.'}
            {last && <span className="block">Última actividad · {last}</span>}
            {zone.previousVolume !== undefined && (
              <span className="block">
                Hasta este día la semana pasada · {fmt.format(zone.previousVolume)} series
              </span>
            )}
          </p>
          <ul className="divide-y divide-[var(--border)]">
            {sources.map((s) => (
              <li key={s.id} className="py-2">
                {s.name}
                <p className="text-xs tabular-nums text-[var(--muted)]">
                  {s.sets} {s.sets === 1 ? 'serie' : 'series'} · {s.reps} {s.reps === 1 ? 'repetición' : 'repeticiones'}
                  {s.kg > 0 && ' · Hasta ' + fmt.format(s.kg) + ' kg'}
                </p>
              </li>
            ))}
          </ul>
          <details className="text-xs leading-relaxed text-[var(--muted)]">
            <summary className="cursor-pointer py-3">¿Cómo se cuentan las series?</summary>
            La barra muestra el trabajo acumulado frente al rango semanal. Una serie cuenta entera cuando esta
            zona hace el trabajo principal. Si ayuda en el movimiento, cuenta la mitad. Por ejemplo, dos
            series de apoyo suman una aquí. Es una estimación del trabajo semanal.
          </details>
        </details>
      ) : (
        <p className="text-xs text-[var(--muted)]">
          Sin actividad esta semana.{last && ' Última vez · ' + last}
        </p>
      )}
    </section>
  );
}
