import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { COPY } from '@/config/copy';
import { PlainLanguageAdapter } from '@/engines/PlainLanguageAdapter';
import { unitFor } from '@/engines/units';
import type { CoachReference, SessionItemDTO } from '@/types/contracts';

const number = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const push = COPY.coachPush;

function mark(low: number, high: number | undefined, unit: string, kg?: number) {
  return (kg ? number(kg) + ' kg · ' : '') + low + (high ? '–' + high : '') + ' ' + unit;
}

function result(ref: CoachReference) {
  if (!ref.target) return null;
  const delta = ref.low - ref.target;
  return <p>Meta anterior · {ref.target} por serie. {delta > 0
    ? 'La superaste por ' + delta + (delta === 1 ? ' repetición' : ' repeticiones') + ' incluso en la serie más corta.'
    : delta === 0 ? 'La cumpliste en todas las series. Podías tener margen.'
    : 'En la serie más corta hiciste ' + ref.low + '.'}</p>;
}

function Reasoning({ item }: { item: SessionItemDTO }) {
  const { evidence, rir } = item.prediction;
  const estimate = item.layer2.e1rm;
  return <details className="mt-1 text-[var(--muted)]">
    <summary className="cursor-pointer py-2 font-medium text-[var(--accent)]">¿Cómo se estima?</summary>
    <div className="space-y-1.5 pb-2">
      {estimate !== null && estimate > 0 && <p>Máximo teórico · {number(estimate)} kg para una sola repetición. Se estima con el peso, las repeticiones y el esfuerzo.</p>}
      {evidence && <>
        <p>{number(item.prediction.kg)} kg por {item.plan.rep_min} {item.plan.rep_min === 1 ? 'repetición' : 'repeticiones'}
          {rir > 0 && item.plan.rep_min > 1 && ' con margen para ' + rir + ' más'} equivalen a unos {number(evidence.required)} kg para una sola.</p>
        {evidence.total > 0 && <p>{evidence.hits} de {evidence.total} marcas recientes alcanzaron esa referencia.
          Es un recuento de días.</p>}
      </>}
      {item.reference && item.inferred_rir !== undefined && <p>Margen estimado la última vez · {PlainLanguageAdapter.reserve(item.inferred_rir)}.</p>}
    </div>
  </details>;
}

export function CoachNote({ item, kg, reps }: { item: SessionItemDTO; kg: number; reps: number }) {
  const { home, prediction: p, reference: ref } = item;
  const unit = home?.unit ?? unitFor(item.ex_id);
  const changed = reps !== p.reps || kg !== p.kg;
  const original = item.homeChoice?.original;
  const variant = original && original.ex_id !== item.ex_id ? original : undefined;
  const before = variant ? variant.reference : ref;
  const pain = item.done.some(s => s.pain !== null && s.pain >= 2);
  const more = p.action === 'up' || (p.action === 'reps_up' && !p.bridge &&
    (p.undoReps !== undefined || (ref && p.reps > (ref.high ?? ref.low))));
  const headline = pain ? 'Si sigue doliendo, detén el ejercicio.'
    : changed && p.action !== 'cut_pain' && (more || variant)
      ? p.undoReps === reps ? 'Mantienes la cantidad anterior.' : 'Ajustaste la propuesta de hoy.'
      : variant ? 'Hoy pasas a una variante más exigente.'
      : more ? push : p.reason_simple;
  const explain = !home && unit === 'reps' && (!!p.evidence || (item.layer2.e1rm ?? 0) > 0);
  // Las instrucciones de seguridad se leen sin abrir el detalle.
  if (pain || item.split || (!before && !explain && !variant && !more))
    return <p className="text-xs leading-5 text-[var(--muted)]">{headline}</p>;

  const why = home && p.undoReps !== undefined
    ? 'La última vez marcaste que fue fácil. Por eso subió la propuesta.'
    : p.action === 'up' && ref && ref.low >= item.plan.rep_max
      ? 'Llegaste al tope del rango. Al subir el peso, volvemos al mínimo de repeticiones.'
      : more && ref?.target && ref.low > ref.target && !home
        ? 'Superaste la meta con este peso. Hoy probamos si puedes sostener un poco más.'
        : p.reason_simple;
  return <details className="group/coach rounded-xl bg-[var(--surface)] px-3 text-xs leading-5">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2 text-[var(--text-soft)] [&::-webkit-details-marker]:hidden">
      <span>{headline}</span>
      <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-[var(--accent)] transition-transform group-open/coach:rotate-180 motion-reduce:transition-none" />
      <span className="sr-only">¿Por qué?</span>
    </summary>
    <div className="space-y-2 border-t border-[var(--border)] pb-2 pt-2 text-[var(--muted)]">
      {variant && <p>Antes hacías {variant.name}. {why}</p>}
      {before && <dl className="grid grid-cols-2 gap-2 tabular-nums">
        <div>
          <dt>{variant ? 'Variante anterior' : 'Anterior'} · {before.date.slice(5).split('-').reverse().join('/')}</dt>
          <dd className="font-semibold text-[var(--text)]">{mark(before.low, before.high, unit, before.kg)}</dd>
        </div>
        <div>
          <dt>{changed ? 'Propuesta original' : 'Hoy por serie'}</dt>
          <dd className="font-semibold text-[var(--accent)]">{mark(p.reps, undefined, unit, p.kg)}</dd>
        </div>
      </dl>}
      {changed && <p>Tu ajuste · {mark(reps, undefined, unit, kg)}</p>}
      {!variant && headline !== why && <p>{why}</p>}
      {before && result(before)}
      {before && home && <p>Usamos la serie más corta{home.perSide ? ' por lado' : ''}.</p>}
      {before && !home && item.plan.technique !== 'normal' && <p>Comparamos solo la serie principal.</p>}
      {explain && <Reasoning item={item} />}
      {ref?.kg && explain && <Link href={'/progreso?ejercicio=' + encodeURIComponent(item.ex_id)}
        prefetch={false} className="inline-flex min-h-10 items-center font-medium text-[var(--accent)]">
        Ver mi historial de fuerza →
      </Link>}
    </div>
  </details>;
}
