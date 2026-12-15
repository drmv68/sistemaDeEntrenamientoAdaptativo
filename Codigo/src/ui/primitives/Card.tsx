import type { HTMLAttributes, ReactNode } from 'react';
import type { Readiness } from '@/types/contracts';
import { STATE_COLOR } from '@/ui/tokens/theme';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  state?: Readiness | 'rest';
  elevated?: boolean;
  children: ReactNode;
}

export function Card({
  state,
  elevated = false,
  className = '',
  style,
  children,
  ...rest
}: CardProps) {
  const accent = state ? STATE_COLOR[state] : undefined;
  return (
    <div
      className={`rounded-2xl border border-[var(--border)] p-4 transition-colors duration-200 ${
        elevated ? 'bg-[var(--card-hi)]' : 'bg-[var(--card)]'
      } ${className}`}
      style={{
        boxShadow: 'var(--shadow-card)',
        ...(accent ? { borderLeftWidth: 3, borderLeftColor: accent } : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}
