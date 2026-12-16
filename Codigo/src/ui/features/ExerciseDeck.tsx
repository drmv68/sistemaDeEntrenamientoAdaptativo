'use client';
import { readPref, writePref } from '@/lib/clientPrefs';

import { CheckCircle2, ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MUSCLE_LABEL } from '@/config/muscles';
import { unitFor } from '@/engines/units';
import { deckMode, modes, openCard, revealCount, scrollStep, type DeckMode } from '@/lib/deck';
import type { SessionItemDTO } from '@/types/contracts';
import { useAccount } from '@/ui/Account';

export interface ExerciseDeckProps {
  items: SessionItemDTO[];
  renderCard: (item: SessionItemDTO) => ReactNode;
  footer?: ReactNode;
}

function Slot({
  item,
  open,
  manual,
  grouped,
  tailDepth,
  onToggle,
  number,
  renderCard,
}: {
  item: SessionItemDTO;
  open: boolean;
  manual: boolean;
  grouped: boolean;
  tailDepth: number;
  onToggle: () => void;
  number: number;
  renderCard: ExerciseDeckProps['renderCard'];
}) {
  // Montar por demanda y conservar los ajustes de peso y repeticiones al recoger la ficha.
  const [visited, setVisited] = useState(open);
  if (open && !visited) setVisited(true);
  const { prediction: p } = item;
  const unit = unitFor(item.ex_id);
  const last = item.done.at(-1);
  const kg = last?.kg ?? p.kg;
  const stackScale =
    !open && grouped && tailDepth > 0 ? (tailDepth === 1 ? 'scale-[0.988]' : 'scale-[0.976]') : '';
  return (
    <div
      className={'relative min-h-[72px] transition-transform duration-200 ' + stackScale}
      data-exercise={item.ex_id}
      data-open={open}
    >
      {!open && (
        <button
          type="button"
          aria-expanded={false}
          onClick={onToggle}
          className="absolute inset-x-0 top-0 flex h-[72px] w-full items-center gap-2.5 rounded-2xl border border-[var(--border-hi)] bg-[var(--card)] px-3 text-left shadow-[var(--shadow-card)] transition-all hover:border-[var(--accent-border)] active:scale-[0.985] active:bg-[var(--card-hi)] cursor-pointer"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-sm font-semibold tabular-nums text-[var(--accent)]">
            {number}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
              {MUSCLE_LABEL[item.chip]}
            </span>
            <span className="block truncate text-sm font-semibold text-[var(--text)]">{item.name}</span>
            <span className="block truncate text-xs tabular-nums text-[var(--muted)]">
              {p.sets} × {last?.reps ?? p.reps} {unit}
              {unit !== 'min' && kg > 0 ? ' · ' + kg + ' kg' : ''}
            </span>
          </span>
          <span className="shrink-0 text-right text-xs font-medium tabular-nums text-[var(--accent)]">
            {item.done.length}/{p.sets}
            <span className="mt-1 block h-1 w-8 overflow-hidden rounded-full bg-[var(--surface-hi)]">
              <span
                className="block h-full bg-[var(--accent)]"
                style={{ width: (100 * item.done.length) / p.sets + '%' }}
              />
            </span>
          </span>
          <ChevronDown size={14} className="shrink-0 text-[var(--muted)]" />
        </button>
      )}
      <div
        inert={!open}
        className={
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ' +
          (open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')
        }
      >
        <div className="min-h-0 overflow-clip">
          {manual && open && (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded
              className="ml-auto flex min-h-10 items-center gap-1.5 px-2 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
            >
              Recoger ficha <ChevronUp size={14} />
            </button>
          )}
          {visited && renderCard(item)}
        </div>
      </div>
    </div>
  );
}

export function ExerciseDeck({ items, renderCard, footer }: ExerciseDeckProps) {
  const { id } = useAccount();
  const preference = 'gym.deck:' + id;
  const [mode, setMode] = useState<DeckMode>(() => {
    try {
      return deckMode(readPref<string>(preference));
    } catch {
      return 'auto';
    }
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [count, setCount] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const pending: { item: SessionItemDTO; number: number }[] = [];
  const completed: SessionItemDTO[] = [];
  items.forEach((item, index) => {
    if (item.done.length >= item.prediction.sets) completed.push(item);
    else pending.push({ item, number: index + 1 });
  });
  const size = pending.length;
  const revealed = mode === 'auto' && size > 0 ? Math.min(count, size) : 0;

  useEffect(() => {
    if (mode !== 'auto' || !size) return;
    let frame = 0;
    let previous = -1;
    const update = () => {
      frame = 0;
      const next = revealCount(window.scrollY, size);
      if (next !== previous) {
        if (previous > 0 && next === 0) setSelected(null);
        previous = next;
        setCount(next);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
    };
  }, [mode, size]);

  // Pista de scroll solo al final (debajo del botón de cierre), evitando huecos vacíos entre fichas y botones.
  useLayoutEffect(() => {
    const content = contentRef.current;
    const spacer = spacerRef.current;
    if (!spacer) return;
    if (!content || mode !== 'auto' || !size) {
      spacer.style.height = '0px';
      return;
    }
    const measure = () => {
      const contentBottom = content.getBoundingClientRect().bottom + window.scrollY;
      const targetDocHeight = window.innerHeight + size * scrollStep + 24;
      const needed = Math.max(0, Math.ceil(targetDocHeight - contentBottom));
      spacer.style.height = needed + 'px';
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      spacer.style.height = '0px';
    };
  }, [mode, size, revealed, selected, showCompleted, completed.length]);

  function choose(next: DeckMode) {
    if (next === mode) return;
    setMode(next);
    setSelected(null);
    setCount(next === 'auto' ? revealCount(window.scrollY, size) : 0);
    try {
      writePref(preference, next);
    } catch {
      /* Modo privado */
    }
  }

  if (!items.length) return null;
  const stackedPile =
    size > 0 && ((mode === 'auto' && revealed === 0 && !selected) || (mode === 'stack' && !selected));

  return (
    <section className="space-y-3 [overflow-anchor:none]" aria-label="Ejercicios de hoy">
      <div ref={contentRef} className="space-y-3">
        {size > 0 && (
          <div
            role="group"
            aria-label="Vista de ejercicios"
            className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1"
          >
            {(Object.keys(modes) as DeckMode[]).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={mode === key}
                onClick={() => choose(key)}
                className={
                  'min-h-10 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer sm:text-xs ' +
                  (mode === key
                    ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)]')
                }
              >
                {modes[key]}
              </button>
            ))}
          </div>
        )}

        {/* Resumen agrupado de completados */}
        {completed.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              className="flex w-full items-center justify-between rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-[var(--accent)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 size={15} />
                {completed.length}{' '}
                {completed.length === 1 ? 'ejercicio completado' : 'ejercicios completados'}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px]">
                {showCompleted ? 'Ocultar' : 'Ver'}
                {showCompleted ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>
            {showCompleted && <div className="space-y-2.5 animate-fade-up">{completed.map(renderCard)}</div>}
          </div>
        )}

        {stackedPile && (
          <p className="flex items-center gap-1.5 px-1 text-[11px] font-medium text-[var(--muted)]">
            <Layers size={12} className="text-[var(--accent)]" aria-hidden="true" />
            {size} {size === 1 ? 'ficha agrupada' : 'fichas agrupadas'} ·{' '}
            {mode === 'auto' ? 'desliza para desplegar o toca una' : 'toca una ficha para abrirla'}
          </p>
        )}

        <div className={stackedPile ? 'space-y-1.5' : 'space-y-2.5'}>
          {pending.map(({ item: it, number }, index) => {
            const key = it.original_ex_id + ':' + it.ex_id;
            const manual = selected === key && (mode === 'stack' || (mode === 'auto' && index >= revealed));
            const open = openCard(mode, index, revealed, manual);
            return (
              <Slot
                key={key}
                item={it}
                number={number}
                renderCard={renderCard}
                open={open}
                manual={manual}
                grouped={stackedPile}
                tailDepth={Math.max(0, index - (mode === 'auto' ? revealed : 0))}
                onToggle={() => setSelected(manual ? null : key)}
              />
            );
          })}
        </div>

        {footer && <div className="pt-1">{footer}</div>}
      </div>

      <div ref={spacerRef} aria-hidden="true" />
    </section>
  );
}
