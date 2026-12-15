'use client';
import { useState, useEffect } from 'react';
import { Account } from '@/ui/Account';
import { TimerProvider } from '@/ui/visuals/DynamicTimerPill';
import Today from '../(main)/hoy/page';

export default function Offline() {
  const [scope, setScope] = useState('');
  useEffect(() => {
    const back = () => location.replace('/hoy');
    if (navigator.onLine) {
      back();
      return;
    }
    const timer = setTimeout(() => setScope(localStorage.getItem('gym.account') ?? ''), 0);
    window.addEventListener('online', back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', back);
    };
  }, []);
  return (
    <div className="mx-auto max-w-md px-4 pb-32 pt-6">
      <p className="mb-4 text-xs text-amber-300">
        Sin conexión · Solo puedes abrir turnos descargados hoy en este dispositivo.
      </p>
      {scope && (
        <Account id={scope} rawId={decodeURIComponent(scope)} name="Atleta" sex="M" admin={false}>
          <TimerProvider>
            <Today />
          </TimerProvider>
        </Account>
      )}
    </div>
  );
}
