'use client';
import { X } from 'lucide-react';
import { PortalTheme } from './PortalTheme';
import { useContext, useEffectEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

let openSheets = 0;
let previousOverflow = '';

export function BottomSheet({ open, ...props }: BottomSheetProps) {
  return open && typeof document !== 'undefined' ? <Panel {...props} /> : null;
}

function Panel({ onClose, title, children }: Omit<BottomSheetProps, 'open'>) {
  const sex = useContext(PortalTheme);
  const dialog = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose);
  const [dragY, setDragY] = useState(0);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  function reset() {
    start.current = null;
    setDragY(0);
  }

  useEffect(() => {
    const original = document.activeElement;
    const el = dialog.current;
    el?.focus({ preventScroll: true });
    if (openSheets++ === 0) previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (
        document.querySelector('[data-popover]') ||
        [...document.querySelectorAll('[data-sheet]')].at(-1) !== el
      )
        return;
      if (e.key === 'Escape') close();
      if (e.key === 'Tab' && el) {
        const focusable = Array.from(
          el.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]',
          ),
        ).filter((x) => x.getClientRects().length);
        const first = focusable[0],
          last = focusable.at(-1);
        if (!first || !last) {
          e.preventDefault();
          return;
        }
        if (e.shiftKey && (document.activeElement === el || document.activeElement === first)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (--openSheets === 0) document.body.style.overflow = previousOverflow;
      if (original instanceof HTMLElement && original.isConnected) original.focus({ preventScroll: true });
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return createPortal(
    <div data-sex={sex} className="fixed inset-0 z-[70] flex items-end justify-center">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[3px] transition-opacity duration-200"
      />
      <div
        ref={dialog}
        data-sheet
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={title ?? 'Detalle'}
        style={{ transform: `translateY(${dragY}px)`, boxShadow: 'var(--shadow-float)' }}
        className={
          'relative outline-none z-10 w-full max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-[var(--border-hi)] bg-[var(--card)] text-[var(--text)] ' +
          (dragY ? '' : 'transition-transform duration-200 ease-out motion-reduce:transition-none')
        }
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 bg-[var(--card)] pl-5 pr-2 pt-2 pb-1 border-b border-[var(--border)]">
          <div
            className="flex min-h-12 flex-1 cursor-grab touch-none select-none items-center py-2 active:cursor-grabbing"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const origin = start.current;
              if (origin?.id !== e.pointerId) return;
              const dy = e.clientY - origin.y;
              setDragY(dy > Math.abs(e.clientX - origin.x) ? dy : 0);
            }}
            onPointerUp={(e) => {
              const origin = start.current;
              if (origin?.id !== e.pointerId) return;
              const dy = e.clientY - origin.y;
              reset();
              if (dy >= 72 && dy > Math.abs(e.clientX - origin.x)) onClose();
            }}
            onPointerCancel={reset}
            onLostPointerCapture={reset}
          >
            <span
              className="absolute top-2 left-1/2 -translate-x-1/2 h-1 w-10 rounded-full bg-[var(--muted)] opacity-60"
              aria-hidden="true"
            />
            {title && <h3 className="font-display text-base font-semibold">{title}</h3>}
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-[var(--surface)] hover:bg-[var(--surface-hi)] active:scale-95"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>
        <div className="px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
