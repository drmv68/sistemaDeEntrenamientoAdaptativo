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
      className={`rounded-2xl border border-white/[0.07] p-4 ${elevated ? 'bg-[#18181D]' : 'bg-[#121216]'} ${className}`}
      style={{
        ...(accent ? { borderLeftWidth: 2, borderLeftColor: accent } : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}
