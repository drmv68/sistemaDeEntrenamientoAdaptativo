'use client';
import { Component, type ReactNode, useEffect, useState, lazy, Suspense, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAccount } from '@/ui/Account';
import { api } from '@/lib/apiClient';
import { readPref, writePref } from '@/lib/clientPrefs';

class GuideBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const Practice = lazy(() => import('./Practice'));
type Status = 'done' | 'skipped';
type Mode = 'welcome' | 'plan' | 'practice' | 'idle';
const hints: Record<string, string> = {
  '/planes': 'Aquí puedes elegir una rutina y conservar tu progreso al cambiar de plan.',
  '/progreso': 'Aquí verás cómo evoluciona tu fuerza semana a semana.',
  '/reloj': '¿Usas Apple Watch? Vincúlalo aquí para entrenar sin sacar el celular.',
};

function Welcome({ start, skip }: { start: () => void; skip: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={skip}
      aria-label="Bienvenida"
      className="m-auto w-[90%] max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--card)] text-[var(--text)] p-6 backdrop:bg-black/80"
    >
      <p className="text-xs text-[var(--muted)]">GUÍA RÁPIDA · 5 PASOS</p>
      <h2 className="my-4 text-2xl font-bold">¡Bienvenido!</h2>
      <p className="text-sm leading-relaxed">
        Hola, gracias por usar mi sistema inteligente e iterativo para acompañar tus entrenamientos. Un
        saludo de parte de la familia Mosquera Vargas. Estamos listos para personalizar tu progreso y
        acompañarte en todos tus entrenamientos.
      </p>
      <p className="my-4">Vamos a hacer un tutorial.</p>
      <button className="w-full rounded-xl bg-white text-black p-3 font-semibold" onClick={start}>
        Comenzar tutorial →
      </button>
      <button className="w-full pt-4 text-sm" onClick={skip}>
        Omitir por ahora
      </button>
    </dialog>
  );
}

export function Onboarding() {
  const { id } = useAccount();
  return (
    <GuideBoundary key={id}>
      <Guide scope={'gym.tutorial_v1:' + id} />
    </GuideBoundary>
  );
}

function Guide({ scope }: { scope: string }) {
  const path = usePathname();
  const router = useRouter();
  const [mode, set] = useState<Mode>('idle');
  const [hint, show] = useState('');
  const plan = useRef(false);
  const manual = useRef(false);
  const choosing = useRef(false);
  const waiting = scope + ':waiting';
  const pending = scope + ':pending';

  useEffect(() => {
    let live = true;
    function retry() {
      const status = readPref<Status>(pending);
      if (status)
        void api('/api/tutorial', { method: 'POST', body: JSON.stringify({ status }) }).then((r) => {
          if (r.ok) writePref(pending, undefined);
        });
    }
    retry();
    window.addEventListener('online', retry);
    function repeat() {
      manual.current = true;
      set('practice');
    }
    function selected() {
      if (!choosing.current && !readPref(waiting, true)) return;
      choosing.current = false;
      writePref(waiting, undefined, true);
      manual.current = true;
      router.push('/hoy');
      set('practice');
    }
    window.addEventListener('gym:guide', repeat);
    window.addEventListener('gym:plan-selected', selected);
    if (!readPref(scope) && path === '/hoy') {
      void api<{ status?: Status; plan: boolean; experienced: boolean }>('/api/tutorial').then((r) => {
        if (!live || manual.current || !r.ok || readPref(scope)) return;
        const data = r.data;
        if (data.status || data.experienced) {
          writePref(scope, data.status ?? 'existing');
          return;
        }
        plan.current = data.plan;
        if (readPref(waiting, true)) {
          set(data.plan ? 'practice' : 'plan');
        } else if (!readPref(scope + ':offered')) {
          writePref(scope + ':offered', true);
          set('welcome');
        }
      });
    }
    return () => {
      live = false;
      window.removeEventListener('online', retry);
      window.removeEventListener('gym:guide', repeat);
      window.removeEventListener('gym:plan-selected', selected);
    };
  }, [scope, pending, waiting, router, path]);

  useEffect(() => {
    const key = scope + path;
    if (!hints[path] || mode !== 'idle' || readPref(key) || readPref(scope) === 'skipped') return;
    const timer = setTimeout(() => show(path), 350);
    return () => clearTimeout(timer);
  }, [mode, path, scope]);

  function exit(status: Status) {
    choosing.current = false;
    manual.current = true;
    set('idle');
    writePref(waiting, undefined, true);
    if (readPref(scope) === 'done' || readPref(scope) === 'skipped') return;
    writePref(scope, status);
    writePref(pending, status);
    void api('/api/tutorial', { method: 'POST', body: JSON.stringify({ status }) }).then((r) => {
      if (r.ok) writePref(pending, undefined);
    });
  }
  if (mode === 'welcome')
    return (
      <Welcome
        skip={() => exit('skipped')}
        start={() => {
          if (plan.current) {
            set('practice');
            return;
          }
          choosing.current = true;
          writePref(waiting, true, true);
          writePref(scope + '/planes', true);
          set('plan');
          router.push('/planes');
        }}
      />
    );
  if (mode === 'practice')
    return (
      <Suspense fallback={<button onClick={() => exit('skipped')}>Omitir guía</button>}>
        <Practice exit={exit} />
      </Suspense>
    );
  if (mode !== 'plan' && (!hints[path] || hint !== path || readPref(scope + path) || readPref(scope) === 'skipped')) return null;
  return (
    <aside className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 w-[90%] max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xl text-sm">
      {mode === 'plan' ? (
        <button className="text-left" onClick={() => router.push('/planes')}>
          Elige tu rutina para empezar →<br />
          Pulsa «Expandir para seleccionar plan» y elige tu rutina. Después practicaremos.
        </button>
      ) : (
        hints[path]
      )}
      <button
        className="min-h-11 font-semibold"
        onClick={() => {
          writePref(scope + path, true);
          show('');
          if (mode === 'plan') exit('skipped');
        }}
      >
        {mode === 'plan' ? 'Omitir' : 'Entendido'}
      </button>
    </aside>
  );
}
