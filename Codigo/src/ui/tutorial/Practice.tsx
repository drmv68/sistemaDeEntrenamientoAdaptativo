'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import './practice.css';

const steps = [
  [
    'exercise-card',
    'Tu entrenamiento ya está listo',
    'Toca la ficha para ver tus series. En tu rutina, «¿Cómo lo hago?» te muestra el movimiento.',
  ],
  [
    'confirm-set',
    'Un toque y listo',
    'Al terminar una serie, pulsa ✓ Serie para registrarla. Pruébalo ahora.',
  ],
  ['rest-timer', 'El descanso empieza solo', 'Añade 15 segundos o salta el descanso para continuar.'],
  [
    'edit-set',
    '¿Levantaste algo diferente?',
    'Toca la serie registrada para corregirla. Así aprendemos de lo que realmente hiciste.',
  ],
  [
    'bottom-nav',
    'Ya estás listo',
    'En Planes → Calibrar fuerza puedes anotar el peso y las repeticiones de una serie para ajustar tus primeras cargas. Es opcional. Consulta tu avance en Progreso.',
  ],
];

function Rest({ next }: { next: () => void }) {
  const [seconds, change] = useState(90);
  useEffect(() => {
    const timer = setInterval(() => change((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div
      data-tour="rest-timer"
      className="flex justify-between items-center rounded-full bg-zinc-800 px-4"
    >
      <span>
        Descanso · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
      <button
        onClick={() => {
          change((s) => s + 15);
          next();
        }}
      >
        +15 s
      </button>
      <button onClick={next}>Saltar</button>
    </div>
  );
}

// Local state only. No session, device, storage or training service dependencies.
export default function Practice({ exit }: { exit: (status: 'done' | 'skipped') => void }) {
  const [step, go] = useState(0);
  const [editing, edit] = useState(false);
  const [kg, weight] = useState('20');
  const [reps, count] = useState('10');
  const root = useRef<HTMLDivElement>(null);
  const finish = useRef(exit);
  useLayoutEffect(() => {
    finish.current = exit;
  });
  useLayoutEffect(() => {
    const siblings = Array.from(document.body.children).filter(
      (e): e is HTMLElement => e instanceof HTMLElement && e !== root.current && !e.inert,
    );
    siblings.forEach((e) => {
      e.inert = true;
    });
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish.current('skipped');
    };
    window.addEventListener('keydown', cancel);
    return () => {
      window.removeEventListener('keydown', cancel);
      document.body.style.overflow = old;
      siblings.forEach((e) => {
        e.inert = false;
      });
    };
  }, []);
  useLayoutEffect(() => {
    if (editing) return;
    const [key, title, description] = steps[step]!;
    const element = root.current?.querySelector('[data-tour="' + key + '"]');
    if (!element) return finish.current('skipped');
    const guide = driver({
      animate: false,
      allowClose: false,
      allowKeyboardControl: false,
      overlayOpacity: 0.72,
      stageRadius: 14,
      stagePadding: 6,
      popoverClass: 'gym-guide',
      showButtons: [],
      onPopoverRender({ wrapper }) {
        const row = document.createElement('div');
        row.className = 'flex justify-between items-center text-xs mb-2';
        row.textContent = '● '.repeat(step + 1) + '○ '.repeat(4 - step) + '  ' + (step + 1) + ' de 5';
        const skip = document.createElement('button');
        skip.textContent = 'Omitir';
        skip.onclick = () => finish.current('skipped');
        row.append(skip);
        wrapper.prepend(row);
      },
    });
    guide.highlight({ element, popover: { title, description, side: step >= 2 ? 'top' : 'bottom' } });
    return () => guide.destroy();
  }, [step, editing]);

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-label="Entrenamiento de práctica"
      aria-modal="true"
      className="gym-practice fixed inset-0 z-[9999] bg-zinc-950 text-white overflow-auto"
    >
      <div className="mx-auto max-w-md p-5 min-h-dvh flex flex-col gap-5">
        <header className="flex justify-between items-center text-sm text-zinc-300">
          Práctica · No se guarda
          {editing && <button onClick={() => exit('skipped')}>Omitir</button>}
        </header>
        <h1 className="text-3xl font-bold">Hoy</h1>
        <section className="rounded-3xl border border-zinc-700 bg-zinc-900 p-4 grid gap-4">
          <button
            data-tour="exercise-card"
            className="text-left"
            disabled={step !== 0}
            onClick={() => go(1)}
          >
            <strong className="block text-lg">Press de pecho en máquina ⌄</strong>3 series · {kg} kg ·{' '}
            {reps} repeticiones
          </button>
          {step === 1 && (
            <button data-tour="confirm-set" className="gym-primary" onClick={() => go(2)}>
              ✓ Serie 1 de 3
            </button>
          )}
          {step >= 2 && !editing && (
            <button
              data-tour="edit-set"
              disabled={step !== 3}
              className="rounded-xl bg-zinc-800"
              onClick={() => edit(true)}
            >
              ✓ Serie 1 · {kg} kg × {reps} · Editar
            </button>
          )}
          {editing && (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                edit(false);
                go(4);
              }}
            >
              <label>
                Peso (kg)
                <input
                  required
                  type="number"
                  step="0.1"
                  min="0"
                  max="999"
                  value={kg}
                  onChange={(e) => weight(e.target.value)}
                />
              </label>
              <label>
                Repeticiones
                <input
                  required
                  type="number"
                  min="1"
                  max="99"
                  value={reps}
                  onChange={(e) => count(e.target.value)}
                />
              </label>
              <button className="gym-primary">Corregir serie 1</button>
              <button
                type="button"
                onClick={() => {
                  weight('20');
                  count('10');
                  edit(false);
                  go(4);
                }}
              >
                Cerrar sin cambiar
              </button>
            </form>
          )}
        </section>
        <div className="flex-1" />
        {step === 2 && <Rest next={() => go(3)} />}
        <div data-tour="bottom-nav" className="text-center pb-3">
          {step === 4 && (
            <button className="gym-primary mb-4" onClick={() => exit('done')}>
              ¡A entrenar!
            </button>
          )}
          <div className="flex justify-around text-sm">
            <strong>Hoy</strong>
            <span>Progreso</span>
            <span>Planes</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
