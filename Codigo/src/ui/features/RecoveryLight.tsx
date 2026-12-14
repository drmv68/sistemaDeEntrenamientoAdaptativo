import { recoveryLight } from '@/engines/recovery';
import type { SessionDTO } from '@/types/contracts';

export function RecoveryLight({ session }: { session: SessionDTO }) {
  const optional = Boolean(session.optional_pm);
  const light = recoveryLight(session.checkin ?? session.morning_checkin);
  if (!light)
    return optional ? (
      <p className="text-xs text-zinc-400">
        Turno PM opcional · Registra cómo te sientes para revisar tu recuperación.
      </p>
    ) : null;
  const good = light.color === 'green';
  const style = good
    ? 'bg-emerald-400/10 text-emerald-300'
    : light.color === 'red'
      ? 'bg-rose-400/10 text-rose-300'
      : 'bg-amber-400/10 text-amber-200';
  return (
    <div role="status" className={'rounded-xl px-4 py-3 text-xs leading-5 ' + style}>
      <p className="font-medium">
        ●{' '}
        {good
          ? 'Recuperación favorable'
          : light.color === 'red'
            ? 'Prioriza el descanso'
            : 'Recuperación parcial'}
        {!session.checkin && session.morning_checkin ? ' · registro AM' : ''}
      </p>
      {!good && <p>{light.reasons.join(' · ')}</p>}
      {optional && (
        <p>Turno PM opcional · {good ? 'Cumples los tres criterios.' : 'Hoy conviene descansar.'}</p>
      )}
    </div>
  );
}
