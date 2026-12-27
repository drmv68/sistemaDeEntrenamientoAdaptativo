'use client';
import { GuideState } from './ExerciseGuide';
import { readPref, writePref } from '@/lib/clientPrefs';

import { CheckCircle2, ChevronDown, ChevronUp, ChevronRight, Layers } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MUSCLE_LABEL } from '@/config/muscles';
import { unitFor } from '@/engines/units';
import { deckMode, modes, openCard, nearTail, type DeckMode } from '@/lib/deck';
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
  const [guideOpen, setGuideOpen] = useState(false);
  const [visited, setVisited] = useState(open);
  if (open && !visited) setVisited(true);
  if (!open && guideOpen) setGuideOpen(false);
  const { prediction: p } = item;
  const unit = item.home?.unit ?? unitFor(item.ex_id);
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
              {p.sets} × {last?.reps ?? p.reps} {unit}{item.home?.perSide && ' por lado'}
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
          {visited && <GuideState value={[guideOpen, setGuideOpen]}>{renderCard(item)}</GuideState>}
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
  const lastChange = useRef(-Infinity);
  const pile = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const pending: { item: SessionItemDTO; number: number }[] = [];
  const completed: SessionItemDTO[] = [];
  items.forEach((item, index) => {
    if (item.done.length >= item.prediction.sets) completed.push(item);
    else pending.push({ item, number: index + 1 });
  });
  const size = pending.length;
  const order = pending.map(({ item }) => item.original_ex_id);
  const [previousOrder, setPreviousOrder] = useState<string[]>(order);
  if (order.length !== previousOrder.length || order.some((key, i) => previousOrder[i] !== key)) {
    setPreviousOrder(order);
    setCount(previousOrder.slice(0, count).filter((key) => order.includes(key)).length);
    if (selected && !order.includes(selected)) setSelected(null);
  }
  const revealed = mode === 'auto' && size > 0 ? Math.min(count, size) : 0;

  useEffect(() => {
    if (mode !== 'auto' || !size || selected) return;
    let frame = 0;
    let previous = window.scrollY;
    let anchor = previous;

    const update = (now: number) => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      const down = y > previous;
      previous = y;
      const group = pile.current;
      if (!group || (now - lastChange.current < 215 && y > 0)) return;
      const remaining = document.documentElement.scrollHeight - window.innerHeight - y;
      if (!down) anchor = Math.min(anchor, y);
      if (down && (y - anchor >= 24 || remaining <= 1)) {
        const next = group.children[revealed];
        if (!next || group.querySelector('input:focus,textarea:focus,select:focus')) return;
        if (
          !nearTail(
            next.getBoundingClientRect().top,
            group.getBoundingClientRect().bottom,
            window.innerHeight,
            remaining,
          )
        )
          return;
        setCount(revealed + 1);
      } else if (!down && revealed) {
        let keep = revealed;
        while (keep > 0) {
          const card = group.children[keep - 1];
          if (
            !card ||
            card.querySelector(':focus-visible') ||
            (y > 0 && card.getBoundingClientRect().top < window.innerHeight * 0.64)
          )
            break;
          keep--;
        }
        if (keep === revealed) return;
        setCount(keep);
      } else return;
      anchor = y;
      lastChange.current = now;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
    };
  }, [mode, size, revealed, selected]);

  useEffect(() => {
    if (!choosing) return;
    const dismiss = (e: PointerEvent) => {
      if (!toggle.current?.parentElement?.contains(e.target as Node)) setChoosing(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [choosing]);

  function choose(next: DeckMode) {
    setChoosing(false);
    toggle.current?.focus({ preventScroll: true });
    if (next === mode) return;
    setMode(next);
    setSelected(null);
    setCount(0);
    try {
      writePref(preference, next);
    } catch {
      /* Modo privado */
    }
  }

  if (!items.length) return null;
  const stackedPile = mode !== 'list';

  return (
    <section className="space-y-3 [overflow-anchor:none]" aria-label="Ejercicios de hoy">
      <div className="space-y-3">
        {size > 0 && (
          <div className="flex items-center justify-between gap-1">
            <span className={(choosing ? 'invisible ' : '') + 'text-xs text-[var(--muted)]'}>
              {size} {size === 1 ? 'pendiente' : 'pendientes'}
            </span>
            <div
              role="group"
              aria-label="Vista de ejercicios"
              onBlur={(event) => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
                  setChoosing(false);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setChoosing(false);
                  toggle.current?.focus();
                }
              }}
              className="relative"
            >
              <button
                type="button"
                ref={toggle}
                aria-expanded={choosing}
                aria-label={(mode === 'auto' ? 'Auto' : modes[mode]) + ' · Cambiar vista'}
                onClick={() => setChoosing((v) => !v)}
                className="flex h-11 cursor-pointer items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent)]"
              >
                <Layers size={15} />
                {!choosing && (mode === 'auto' ? 'Auto' : modes[mode])}
                <ChevronRight size={14} className={choosing ? '' : 'rotate-180'} />
              </button>
              {choosing && (
                <div className="absolute right-full top-0 z-10 flex h-11 origin-right items-center rounded-full border border-[var(--border)] bg-[var(--card)] px-1 shadow-lg">
                  {(Object.keys(modes) as DeckMode[]).map((key) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={mode === key}
                      onClick={() => choose(key)}
                      className={
                        'h-10 cursor-pointer rounded-full px-1 text-[10px] min-[375px]:px-1.5 min-[375px]:text-[11px] font-semibold ' +
                        (mode === key ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'text-[var(--text)]')
                      }
                    >
                      {modes[key]}
                    </button>
                  ))}
                </div>
              )}
            </div>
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

        <div ref={pile} className="space-y-2.5">
          {pending.map(({ item: it, number }, index) => {
            const key = it.original_ex_id;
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
    </section>
  );
}
