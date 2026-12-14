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
            ? 'border-[#10B981]/60 bg-[#10B981]/20 text-[#10B981]'
            : 'border-white/15 bg-white/5 text-[#A1A1AA] hover:text-[#F4F4F5]'
        }`}
      >
        ?
      </span>
    </button>
  );
}
