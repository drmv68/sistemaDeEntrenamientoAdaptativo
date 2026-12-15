'use client';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useDevice } from '@/ui/hooks/useDevice';
import { HelpDot } from '@/ui/primitives/HelpDot';
import { BottomSheet } from './BottomSheet';
import { Popover } from './Popover';
import { TechAccordion } from './TechAccordion';

export interface SmartDisclosureProps {
  title: string;
  trigger: ReactNode;
  simple: () => ReactNode;
  tech?: () => ReactNode;
  className?: string;
  hover?: boolean;
}

const DISCLOSURE_EVENT = 'gym:disclosure-open';

export function SmartDisclosure({
  title,
  trigger,
  simple,
  tech,
  className = '',
  hover = false,
}: SmartDisclosureProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const id = useId();
  const { canHover } = useDevice();
  const [open, setOpen] = useState(false);
  const [techOpen, setTechOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    const onOtherOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) {
        clearTimer();
        setOpen(false);
        setTechOpen(false);
      }
    };
    window.addEventListener(DISCLOSURE_EVENT, onOtherOpen);
    return () => {
      clearTimer();
      window.removeEventListener(DISCLOSURE_EVENT, onOtherOpen);
    };
  }, [id]);

  const openNow = useCallback(() => {
    window.dispatchEvent(new CustomEvent(DISCLOSURE_EVENT, { detail: id }));
    setOpen(true);
  }, [id]);

  const closeNow = useCallback(() => {
    clearTimer();
    setOpen(false);
    setTechOpen(false);
  }, []);

  const scheduleOpen = () => {
    clearTimer();
    timerRef.current = window.setTimeout(openNow, 120);
  };

  const scheduleClose = () => {
    clearTimer();
    timerRef.current = window.setTimeout(closeNow, 150);
  };

  const body = () => (
    <div className="space-y-2 text-sm text-[var(--text)]">
      <div className="flex items-start justify-between gap-3">
        <div className="leading-relaxed text-[var(--text-soft)]">{simple()}</div>
        {tech && <HelpDot open={techOpen} onClick={() => setTechOpen((v) => !v)} />}
      </div>
      {tech && <TechAccordion open={techOpen}>{tech}</TechAccordion>}
    </div>
  );

  return (
    <div
      ref={anchor}
      className={`relative inline-block ${className}`}
      onMouseEnter={canHover && hover ? scheduleOpen : undefined}
      onMouseLeave={canHover && hover ? scheduleClose : undefined}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          clearTimer();
          if (open && !(hover && canHover)) closeNow();
          else openNow();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (open) closeNow();
            else openNow();
          }
        }}
        className="cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] rounded-lg"
      >
        {trigger}
      </div>

      {open && canHover && (
        <Popover
          anchor={anchor}
          open={open}
          onClose={closeNow}
          onMouseEnter={clearTimer}
          onMouseLeave={hover ? scheduleClose : undefined}
        >
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{title}</p>
          {body()}
        </Popover>
      )}

      {open && !canHover && (
        <BottomSheet open={open} onClose={closeNow} title={title}>
          {body()}
        </BottomSheet>
      )}
    </div>
  );
}
