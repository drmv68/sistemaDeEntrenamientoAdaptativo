'use client';
import { CheckCircle2, ChevronDown, ChevronUp, Layers } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { MUSCLE_LABEL } from '@/config/muscles';
import type { SessionItemDTO } from '@/types/contracts';

export interface ExerciseDeckProps {
  items: SessionItemDTO[];
  renderCard: (item: SessionItemDTO) => ReactNode;
}

/**
 * Tarjetero estilo notificaciones de iOS:
 * - Arriba muestra el ejercicio actual enfocado y los siguientes apilados en abanico.
 * - Al bajar (scroll) o tocar el tarjetero, despliega suavemente toda la lista.
 * - Al volver arriba (o pulsar "Apilar"), vuelve a reunir las tarjetas pendientes.
 */
export function ExerciseDeck({ items, renderCard }: ExerciseDeckProps) {
  const [expanded, setExpanded] = useState(false);
  const [pinnedList, setPinnedList] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  const completed = items.filter((it) => it.done.length >= it.prediction.sets);
  const pending = items.filter((it) => it.done.length < it.prediction.sets);

  useEffect(() => {
    const onScroll = () => {
      if (pinnedList) return;
      if (window.scrollY > 95) setExpanded(true);
      else if (window.scrollY <= 18) setExpanded(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [pinnedList]);

  if (items.length === 0) return null;

  const isStacked = !expanded && !pinnedList && pending.length > 1;
  const activeFirst = pending[0];
  const tucked = pending.slice(1);

  return (
    <section className="space-y-3" aria-label="Ejercicios de hoy">
      {/* Barra compacta de control del tarjetero */}
      {pending.length > 1 && (
        <div className="flex items-center justify-between px-1 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Layers size={13} className="text-[var(--accent)]" aria-hidden="true" />
            {isStacked
              ? `En foco · ${tucked.length} ${tucked.length === 1 ? 'pendiente' : 'pendientes'} en tarjetero`
              : `${pending.length} ejercicios en lista`}
          </span>
          <button
            type="button"
            onClick={() => {
              if (isStacked) {
                setPinnedList(true);
                setExpanded(true);
              } else {
                setPinnedList(false);
                setExpanded(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--surface-hi)] cursor-pointer transition-colors"
          >
            {isStacked ? (
              <>
                Desplegar todos <ChevronDown size={13} />
              </>
            ) : (
              <>
                Apilar <ChevronUp size={13} />
              </>
            )}
          </button>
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

      {/* Tarjeta activa + pila iOS o lista completa desplegada */}
      {isStacked && activeFirst ? (
        <div className="space-y-2">
          <div className="relative z-20">{renderCard(activeFirst)}</div>

          {/* Tarjetero apilado estilo Apple Notifications */}
          <div
            role="button"
            tabIndex={0}
            aria-label={`Desplegar ${tucked.length} ejercicios siguientes`}
            onClick={() => {
              setPinnedList(true);
              setExpanded(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setPinnedList(true);
                setExpanded(true);
              }
            }}
            className="relative cursor-pointer pt-1 select-none"
          >
            {tucked.slice(0, 3).map((it, idx) => {
              const scale = 1 - idx * 0.035;
              const opacity = 1 - idx * 0.22;
              return (
                <div
                  key={it.ex_id}
                  style={{
                    transform: `scale(${scale})`,
                    opacity,
                    marginTop: idx === 0 ? 0 : -46,
                    zIndex: 10 - idx,
                    boxShadow: 'var(--shadow-card)',
                  }}
                  className="relative rounded-2xl border border-[var(--border-hi)] bg-[var(--card)] px-4 py-3.5 transition-all duration-200 hover:translate-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                        Siguiente · {MUSCLE_LABEL[it.chip]}
                      </p>
                      <p className="truncate text-sm font-semibold text-[var(--text)]">{it.name}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium tabular-nums text-[var(--muted)]">
                      {it.prediction.sets}×{it.prediction.reps}
                    </span>
                  </div>
                </div>
              );
            })}
            <p className="mt-2 text-center text-[11px] font-medium text-[var(--muted)]">
              Toca el tarjetero o desliza hacia abajo para ver los {tucked.length} siguientes
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3 animate-fade-up">{pending.map(renderCard)}</div>
      )}
    </section>
  );
}
