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
          <div className="rounded-xl border border-white/[0.06] bg-black/35 p-3 font-mono text-xs leading-relaxed text-[#A1A1AA]">
            {children()}
          </div>
        )}
      </div>
    </div>
  );
}
