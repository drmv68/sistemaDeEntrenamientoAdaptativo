'use client';
import { PortalTheme } from './PortalTheme';
import { useContext, useEffectEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

export function BottomSheet({ open, onClose, title, children }: BottomSheetProps) {
  const sex = useContext(PortalTheme);
  const dialog = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose);
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const original = document.activeElement;
    const el = dialog.current;
    el?.focus({ preventScroll: true });
    const prevOverflow = document.body.style.overflow;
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
      document.body.style.overflow = prevOverflow;
      if (original instanceof HTMLElement && original.isConnected) original.focus({ preventScroll: true });
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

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
        onTouchStart={(e) => {
          if (e.currentTarget.scrollTop > 0) return;
          startY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          if (startY.current === null) return;
          const delta = (e.touches[0]?.clientY ?? startY.current) - startY.current;
          if (delta > 0) setDragY(delta);
        }}
        onTouchEnd={() => {
          if (dragY > 80) onClose();
          setDragY(0);
          startY.current = null;
        }}
        style={{ transform: `translateY(${dragY}px)`, boxShadow: 'var(--shadow-float)' }}
        className="relative outline-none z-10 w-full max-w-md max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[var(--border-hi)] bg-[var(--card)] text-[var(--text)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] transition-transform duration-200 ease-out"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-hi)]" aria-hidden="true" />
        {title && <h3 className="font-display mb-3 text-base font-semibold text-[var(--text)]">{title}</h3>}
        {children}
      </div>
    </div>,
    document.body,
  );
}
