'use client';
import dynamic from 'next/dynamic';
import { createContext, useContext, useId, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { HomeExercise, MuscleId } from '@/types/contracts';

// La apertura pertenece a la ficha. La imagen y los pasos pertenecen a la variante.
export const GuideState = createContext<[boolean, Dispatch<SetStateAction<boolean>>] | null>(null);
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
  const [open, setOpen] = useContext(GuideState) ?? local;
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div onKeyDown={event => {
      // Escape en la foto ampliada pertenece al diálogo, que se monta en un portal.
      if (open && event.key === 'Escape' && event.currentTarget.contains(event.target as Node)) close();
    }}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(wasOpen => !wasOpen)}
        className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-[var(--accent)]"
      >
        <span aria-hidden="true" className="text-base">{open ? '×' : '▷'}</span> ¿Cómo lo hago?
      </button>
      {open && (
        <div id={panelId}>
          <Demo key={JSON.stringify([props.id, !!props.home, props.query, props.name])} {...props} />
          <button
            type="button"
            className="mt-1 min-h-11 w-full cursor-pointer rounded-xl bg-[var(--surface)] text-xs font-medium text-[var(--text-soft)]"
            onClick={close}
          >
            Cerrar guía
          </button>
        </div>
      )}
    </div>
  );
}
