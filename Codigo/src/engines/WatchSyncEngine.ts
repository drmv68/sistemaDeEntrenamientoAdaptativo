import { hasLegacyDefaults } from './evidence';
import type { SetLog } from '@/types/contracts';

// El orden de recepción nunca concede autoridad para modificar una medición anterior.
export function resolveSyncConflict(
  previous: SetLog | undefined,
  incoming: SetLog,
  deleted: readonly string[] = [],
) {
  if (deleted.includes(incoming.id)) return 'conflict';
  if (!previous) return incoming.revision ? 'conflict' : 'insert';
  if (previous.ex_id !== incoming.ex_id || previous.set_idx !== incoming.set_idx) return 'conflict';
  if (
    previous.kg === incoming.kg &&
    previous.reps === incoming.reps &&
    (previous.homeEffort ?? null) === (incoming.homeEffort ?? null) &&
    ((previous.tech === incoming.tech && previous.pain === incoming.pain &&
      !(hasLegacyDefaults(previous) && incoming.ratings_explicit)) ||
      (hasLegacyDefaults(previous) &&
        incoming.source === 'watch' &&
        incoming.tech === null &&
        incoming.pain === null)) &&
    previous.effort_reported === incoming.effort_reported &&
    (incoming.effort_reported === false || previous.rir === incoming.rir)
  )
    return 'replay';
  return incoming.revision === (previous.revision ?? 0) ? 'update' : 'conflict';
}
