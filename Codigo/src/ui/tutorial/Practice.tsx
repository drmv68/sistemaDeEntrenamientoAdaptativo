'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Minus, Plus, X } from 'lucide-react';
import { GOAL_PROFILES } from '@/config/constants';
import { COPY } from '@/config/copy';
import { writePref } from '@/lib/clientPrefs';
import { poseFor } from '@/lib/poseLibrary';
import { PoseGuide } from '@/ui/features/PoseGuide';
import { Button } from '@/ui/primitives/Button';
import type { PlanGoal } from '@/types/contracts';
import './practice.css';

const purpose: Record<PlanGoal, string> = {
  muscle: 'Busca completar más repeticiones con buena técnica. Cuando el peso se te quede corto, podremos sugerirte subirlo.',
  strength: 'Busca mover más peso sin perder el control. Compara tus series del mismo ejercicio, incluso si el cambio es pequeño.',
  balance: 'Busca terminar con energía para volver otro día. Deja al menos dos repeticiones que aún podrías hacer con buena técnica.',
  cut: 'Mientras bajas de peso, intenta conservar tu fuerza. Mantener las mismas repeticiones con la misma carga también cuenta.',
};

type Props = {
  goal?: PlanGoal;
  home?: boolean;
  plan?: boolean;
  manual: boolean;
  offeredKey?: string;
  exit: (status: 'done' | 'skipped') => void;
};

export function explainExample(reps: number) {
  if (reps < 8) return 'Quedaste por debajo del rango. Si el esfuerzo fue alto, descansa y prueba una variante más fácil.';
  if (reps < 10) return 'Estás dentro del rango. Si terminaste con control, la próxima vez puedes intentar una más.';
  if (reps === 10) return 'Llegaste al tope. Antes de subir el peso importa cómo terminaste y si lo lograste en las demás series.';
  return 'Superaste la propuesta. Registra lo que hiciste y revisa si conservaste la técnica antes de exigir más.';
}

// Deliberately independent of the workout, its timer and the offline queue.
function Example({home}:{home?:boolean}) {
  const [reps, setReps] = useState(10);
  const [saved, setSaved] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const pose = poseFor('bodyweight squat')!;
  return (
    <section className="lesson-example" aria-label="Ejemplo de una serie">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="font-semibold text-base">{pose.name}</h3>
        <span className="text-xs text-[var(--muted)]">Ejemplo · No se guarda</span>
      </div>
      <p className="text-sm"><strong>2 series de 8 a 10 repeticiones.</strong> Baja y sube de 8 a 10 veces, descansa y repite la serie.</p>
      <details className="lesson-more">
        <summary>¿Cómo lo hago? <ChevronDown size={17} aria-hidden /></summary>
        <PoseGuide guide={pose} />
      </details>
      {!saved && (
        <>
          <p className="text-sm">{correcting ? 'Ajusta la cantidad y confirma el cambio.' : '¿Hiciste 8 en vez de 10? Pulsa − dos veces y confirma.'}</p>
          <div className="lesson-counter">
            <button type="button" aria-label="Restar una repetición" disabled={reps <= 1} onClick={() => setReps(v => v - 1)}><Minus size={18}/></button>
            <output className="text-sm tabular-nums"><strong className="text-lg">{reps}</strong> {reps === 1 ? 'repetición' : 'repeticiones'}</output>
            <button type="button" aria-label="Sumar una repetición" disabled={reps >= 20} onClick={() => setReps(v => v + 1)}><Plus size={18}/></button>
          </div>
        </>
      )}
      <Button full variant={saved ? 'ghost' : 'soft'} onClick={() => {
        if (saved) setCorrecting(true);
        setSaved(!saved);
      }}>
        <Check size={17} aria-hidden />
        {saved ? 'Serie 1 · ' + reps + (reps === 1 ? ' rep' : ' reps') + ' · Corregir' : correcting ? 'Corregir serie 1' : 'Serie 1 de 2'}
      </Button>
      <div role="status" aria-live="polite" aria-atomic="true">
        {saved && <div className="animate-fade-up space-y-2 text-sm">
          <div aria-hidden className="flex gap-1"><span className="h-1 flex-1 rounded bg-[var(--accent)]"/><span className="h-1 flex-1 rounded bg-[var(--border-hi)]"/></div>
          <p> {home && reps >= 10 ? 'Anota lo que hiciste. En la última serie puedes marcar «Fácil» o «Me costó» para ajustar la próxima vez.' : explainExample(reps)}</p>
          <p className="text-[var(--muted)]">En tu rutina, el descanso empieza solo. Toca el reloj para sumar 30 s o la serie para corregirla.</p>
        </div>}
      </div>
    </section>
  );
}

export default function Practice({ manual, plan, home, goal, exit, offeredKey }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const intent = !home && goal && purpose[goal];
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    heading.current?.focus({ preventScroll: true });
    if (offeredKey) writePref(offeredKey, true);
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = old;
    };
  }, [offeredKey]);

  return (
    <dialog ref={dialog} className="lesson" aria-labelledby="guide-title"
      onCancel={e => { e.preventDefault(); exit('skipped'); }}>
      <header className="flex items-center justify-between gap-2 px-5">
        <span className="text-xs font-semibold tracking-wide text-[var(--accent)]">
          {goal ? GOAL_PROFILES[goal].label : 'Guía rápida'} · {home ? 'En casa' : 'Entrenamiento'}
        </span>
        <button className="tap flex items-center justify-center" aria-label="Cerrar guía" onClick={() => exit('skipped')}><X size={19}/></button>
      </header>
      <div className="lesson-scroll">
        <h2 id="guide-title" ref={heading} tabIndex={-1} className="font-display text-2xl font-semibold tracking-tight outline-none">
          {home ? 'Gana fuerza para tu día a día' : '¿Cómo sé si voy mejorando?'}
        </h2>
        <p>{intent || (home
          ? 'Piensa en levantarte del sofá o subir escaleras con más facilidad. Empieza con movimientos que puedas controlar.'
          : 'Pasar de 8 a 9 repeticiones con el mismo peso y buena técnica ya es avanzar. Registra lo que hiciste para que podamos ajustar tu próxima sesión.')}</p>
        {plan === false && <p><strong>En Planes,</strong> pulsa «Expandir para seleccionar plan». Elige tu rutina y tu objetivo.</p>}
        <p><strong>Antes de empezar.</strong> En Hoy, «{COPY.checkin.title}» es opcional. {home ? 'Si algo te duele, detén ese movimiento. Puedes cambiar de variante.' : 'Si vienes con cansancio o molestias, podemos aplazar una subida de peso.'}</p>
        <Example home={home} />
        <p><strong>Al terminar.</strong> Pulsa «{COPY.session.finish}». En Progreso podrás comparar tus marcas y ver qué músculos trabajaste. Fíjate en la tendencia de varias semanas.</p>
        {home ? <details className="lesson-more">
          <summary>¿Cómo progreso sin pesas? <ChevronDown size={17} aria-hidden /></summary>
          <p>En la última serie de fuerza puedes marcar «Fácil» o «Me costó». Si todo va bien, prueba un poco más dentro del rango del plan. Cambiar de variante es opcional.</p>
          <p>Si ves segundos, pulsa «Medir» y luego confirma el tiempo que lograste. Si dice «por lado», haz ambos lados antes de marcar la serie.</p>
        </details> : <details className="lesson-more">
          <summary>¿Cómo elijo el peso y el esfuerzo? <ChevronDown size={17} aria-hidden /></summary>
          <p>Si ya conoces una marca, en Planes → Calibrar fuerza anota el peso y las repeticiones de una serie que hiciste con control. Es opcional. Si la omites, ajusta el peso propuesto y registra el real.</p>
          <p>Si la ficha dice «2 en reserva», termina cuando creas que aún podrías hacer dos repeticiones más con buena técnica. Cuenta solo las que hiciste.</p>
          <p>Si completas todas las series en el extremo alto del rango, el sistema puede sugerir más peso. También considera el esfuerzo, las molestias y tus registros anteriores.</p>
        </details>}
        <details className="lesson-more">
          <summary>¿Y si algo se me dificulta? <ChevronDown size={17} aria-hidden /></summary>
          <p>En la ficha, abre «¿Cómo lo hago?» para ver la guía. Si sientes dolor, detén el ejercicio y anótalo en «{COPY.session.somethingWrong}».</p>
          <p>Para practicar sin material, abre Planes → Practicar en casa. Las marcas de práctica quedan en este dispositivo y no cambian las cargas de tu plan.</p>
        </details>
        <p className="text-xs text-[var(--muted)]">Puedes volver desde Tu espacio → Cómo entrenar.</p>
      </div>
      <footer>
        <Button full onClick={() => exit('done')}>{manual ? 'Volver a la app' : plan ? 'Ver mi día' : 'Ver planes'}</Button>
      </footer>
    </dialog>
  );
}
