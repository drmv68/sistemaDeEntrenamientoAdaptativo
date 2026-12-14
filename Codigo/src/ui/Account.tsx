'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { watchTraining } from '@/lib/trainingAlerts';
import { setAccount } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import { CACHE_PREFIX } from '@/config/constants';

const Context = createContext({ id: '', admin: false });
export const useAccount = () => useContext(Context);

export function Account({ id, admin, children }: { id: string; admin: boolean; children: ReactNode }) {
  const [ready, setReady] = useState('');
  useEffect(() => {
    setAccount(id);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production' && navigator.onLine) {
      void navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => reg.active?.postMessage('refresh'))
        .catch(() => {});
    }
    const timer = setTimeout(() => setReady(id), 0);
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', onShow);
    const reload = (event: StorageEvent) => {
      if (event.key === 'gym.account' && event.newValue !== id) location.reload();
    };
    try {
      localStorage.setItem('gym.account', id);
      // Descartar solo cachés antiguas sin propietario, nunca operaciones pendientes.
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(CACHE_PREFIX + '/')) localStorage.removeItem(key);
      }
    } catch {
      /* El modo privado puede denegar almacenamiento. */
    }
    window.addEventListener('storage', reload);
    const stopTraining = watchTraining(id);
    return () => {
      stopTraining();
      window.removeEventListener('pageshow', onShow);
      clearTimeout(timer);
      window.removeEventListener('storage', reload);
    };
  }, [id]);
  return (
    <Context.Provider value={{ id, admin }}>
      {ready === id ? (
        children
      ) : (
        <div className="mx-auto max-w-md space-y-4 px-4 pt-5" role="status" aria-label="Cargando tu cuenta">
          <Skeleton className="h-16" />
          <Skeleton className="h-12" />
          <Skeleton className="h-48" />
        </div>
      )}
    </Context.Provider>
  );
}

export function Logout() {
  const { id } = useAccount();
  async function leave() {
    if (pendingCount() && !confirm('Hay datos pendientes. Se conservarán para esta cuenta. ¿Salir?')) return;
    try {
      const res = await fetch('/api/auth', { method: 'DELETE' });
      if (!res.ok) throw Error();
    } catch {
      alert('Sin conexión. Vuelve a intentar cerrar sesión.');
      return;
    }
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(CACHE_PREFIX + id + ':')) localStorage.removeItem(key);
      }
      localStorage.removeItem('gym.account');
    } finally {
      location.replace('/login');
    }
  }
  return (
    <button className="min-h-11 px-3 text-xs text-zinc-400" onClick={leave}>
      Salir
    </button>
  );
}
