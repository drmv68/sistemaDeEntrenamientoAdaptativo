'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
  loading?: boolean;
  full?: boolean;
  children: ReactNode;
}

const VARIANTS: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-[#10B981] text-[#09090B] font-semibold hover:brightness-110',
  ghost: 'bg-white/5 text-[#F4F4F5] border border-white/10 hover:bg-white/10',
  danger: 'bg-[#EF4444]/15 text-[#FCA5A5] border border-[#EF4444]/30 hover:bg-[#EF4444]/25',
};

const SIZES: Record<NonNullable<ButtonProps['size']>, string> = {
  md: 'min-h-[44px] px-4 text-sm',
  lg: 'min-h-[50px] px-5 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  full = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none select-none cursor-pointer ${VARIANTS[variant]} ${SIZES[size]} ${full ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      )}
      {children}
    </button>
  );
}
