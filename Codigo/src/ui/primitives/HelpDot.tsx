'use client';

export interface HelpDotProps {
  open: boolean;
  onClick: () => void;
  label?: string;
}

export function HelpDot({ open, onClick, label = 'Ver detalle técnico' }: HelpDotProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="inline-flex h-11 w-11 -m-2.5 items-center justify-center cursor-pointer"
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-150 ${
          open
            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'border-[var(--border-hi)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
        }`}
      >
        ?
      </span>
    </button>
  );
}
