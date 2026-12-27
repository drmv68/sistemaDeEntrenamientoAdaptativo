import type { SessionDTO, SessionItemDTO } from '@/types/contracts';

export function missingSets(item: SessionItemDTO) {
  return item.split === 'previous' ? 0 : Math.max(0, item.prediction.sets - item.done.length);
}

// El cierre es un estado del registro. El cumplimiento se mide por ejercicio.
export function completion(session: Pick<SessionDTO, 'items' | 'summary'>) {
  const items = session.items ?? [];
  const missing = items.reduce((n, item) => n + missingSets(item), 0);
  const done = session.summary?.sets ?? items.reduce((n, item) => n + item.done.length, 0);
  const total = done + missing;
  const percent = total ? Math.min(missing ? 99 : 100, Math.round((100 * done) / total)) : 0;
  const title = missing ? 'Entrenamiento finalizado' : 'Entrenamiento completado';
  const label = missing
    ? `${done}/${total} series · ${percent} %`
    : done + (done === 1 ? ' serie' : ' series');
  return { done, total, missing, percent, title, label };
}
