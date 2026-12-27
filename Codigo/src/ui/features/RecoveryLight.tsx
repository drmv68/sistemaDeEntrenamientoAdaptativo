import { recoveryLight } from '@/engines/recovery';
import type { SessionDTO } from '@/types/contracts';

export function RecoveryLight({ session }: { session: SessionDTO }) {
  const optional = session.optional_pm === session.day_key;
  const light = recoveryLight(session.checkin ?? session.morning_checkin);
  if (!light)
    return optional ? (
      <p className="text-xs text-[var(--muted)]">
        Turno de tarde opcional · Registra cómo te sientes para revisar tu recuperación.
      </p>
    ) : null;
  const good = light.color === 'green';
  const style = good
    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
    : light.color === 'red'
      ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]'
      : 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]';
  return (
    <div role="status" className={`rounded-2xl border px-4 py-3 text-xs leading-5 ${style}`}>
      <p className="font-semibold">
        ●{' '}
        {good
          ? 'Recuperación favorable'
          : light.color === 'red'
            ? 'Prioriza el descanso'
            : 'Recuperación parcial'}
        {!session.checkin && session.morning_checkin ? ' · registro AM' : ''}
      </p>
      {!good && <p className="opacity-90">{light.reasons.join(' · ')}</p>}
      {optional && (
        <p>
          Turno de tarde opcional ·{' '}
          {good
            ? 'Dormiste bien, tienes energía y las molestias son leves o nulas. Puedes hacer el turno de la tarde.'
            : 'Hoy conviene descansar.'}
        </p>
      )}
    </div>
  );
}
