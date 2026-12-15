'use client';
import { useSyncExternalStore, useEffect } from 'react';
import { Account } from '@/ui/Account';
import { TimerProvider } from '@/ui/visuals/DynamicTimerPill';
import Today from '../(main)/hoy/page';

function listen(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}
function read(key: string) {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}
function useStored(key: string) {
  return useSyncExternalStore(
    listen,
    () => read(key),
    () => '',
  );
}
export default function Offline() {
  const scope = useStored('gym.account');
  const name = useStored('gym.name') || 'Atleta';
  const sex = useStored('gym.sex') === 'F' ? 'F' : 'M';
  useEffect(() => {
    const back = () => location.replace('/hoy');
    if (navigator.onLine) {
      back();
      return;
    }

    window.addEventListener('online', back);
    return () => {
      window.removeEventListener('online', back);
    };
  }, []);
  return (
    <div data-sex={sex} className="mx-auto max-w-md px-4 pb-32 pt-6">
      <p className="mb-4 text-xs text-[var(--gold)]">
        Sin conexión · Solo puedes abrir turnos descargados hoy en este dispositivo.
      </p>
      {scope && (
        <Account id={scope} rawId={decodeURIComponent(scope)} name={name} sex={sex} admin={false}>
          <TimerProvider>
            <Today />
          </TimerProvider>
        </Account>
      )}
    </div>
  );
}
