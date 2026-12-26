'use client';
import { useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { PortalTheme } from './PortalTheme';

export interface PopoverProps {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  children: ReactNode;
}

export function Popover({ anchor, open, onClose, onMouseEnter, onMouseLeave, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const sex = useContext(PortalTheme);
  useLayoutEffect(() => {
    const el = ref.current,
      trigger = anchor.current;
    if (!open || !el || !trigger) return;
    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const pad = 12,
        gap = 6;
      const w = document.documentElement.clientWidth;
      const h = window.innerHeight;
      const left = rect.left + el.offsetWidth + pad > w ? rect.right - el.offsetWidth : rect.left;
      el.style.left = Math.max(pad, Math.min(w - pad - el.offsetWidth, left)) + 'px';
      const below = h - rect.bottom - gap - pad;
      const above = rect.top - gap - pad;
      const up = below < el.scrollHeight && above > below;
      el.style.maxHeight = Math.max(0, up ? above : below) + 'px';
      el.style.top = (up ? rect.top - gap - el.offsetHeight : rect.bottom + gap) + 'px';
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const outside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node) && !trigger.contains(e.target as Node)) onClose();
    };
    const observer = new ResizeObserver(place);
    observer.observe(el);
    observer.observe(trigger);
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', outside);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', outside);
    };
  }, [anchor, open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      ref={ref}
      data-sex={sex}
      data-popover
      role="dialog"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ boxShadow: 'var(--shadow-float)' }}
      className="fixed z-[80] w-72 max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-[var(--border-hi)] bg-[var(--card)] text-[var(--text)] p-4"
    >
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="float-right -mt-2 -mr-2 ml-1 grid size-11 cursor-pointer place-items-center rounded-full hover:bg-[var(--surface)]"
      >
        <X aria-hidden="true" size={18} />
      </button>
      {children}
    </div>,
    document.body,
  );
}
