'use client';
import type { ReactNode } from 'react';

export interface TechAccordionProps {
  open: boolean;
  children: () => ReactNode;
}

export function TechAccordion({ open, children }: TechAccordionProps) {
  return (
    <div
      className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
        open ? 'grid-rows-[1fr] opacity-100 mt-3' : 'grid-rows-[0fr] opacity-0'
      }`}
    >
      <div className="overflow-hidden">
        {open && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3 font-mono text-xs leading-relaxed text-[var(--muted)]">
            {children()}
          </div>
        )}
      </div>
    </div>
  );
}
