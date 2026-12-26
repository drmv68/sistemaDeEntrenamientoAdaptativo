'use client';
import dynamic from 'next/dynamic';
import { createContext, useContext, useState } from 'react';

import type { HomeExercise, MuscleId } from '@/types/contracts';

// La apertura pertenece a la ficha. La imagen y los pasos pertenecen a la variante.
export const GuideState = createContext<[boolean, (value: boolean) => void] | null>(null);
const Demo = dynamic(() => import('./ExerciseDemo'), {
  loading: () => (
    <p role="status" className="text-sm">
      Cargando guía…
    </p>
  ),
});
export type GuideProps = {
  id?: string;
  home?: HomeExercise;
  chip?: MuscleId;
  name: string;
  query?: string;
  tip: string;
};

export function ExerciseGuide(props: GuideProps) {
  const local = useState(false);
  const [open, toggle] = useContext(GuideState) ?? local;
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
      {open && <Demo key={JSON.stringify([props.id, !!props.home, props.query, props.name])} {...props} />}
    </div>
  );
}
