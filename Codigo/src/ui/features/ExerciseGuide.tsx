'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';

const Demo = dynamic(() => import('./ExerciseDemo'), {
  loading: () => <p role="status" className="text-sm">Cargando guía…</p>,
});
type Props = { name: string; query?: string; tip: string };

export function ExerciseGuide(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => toggle(!open)}
        className="flex items-center gap-2 text-xs font-medium text-[var(--accent)] min-h-11"
      >
        <span aria-hidden="true">{open ? '−' : '▷'}</span> ¿Cómo lo hago?
      </button>
      {open && <Demo key={props.query ?? props.name} {...props} />}
    </div>
  );
}
