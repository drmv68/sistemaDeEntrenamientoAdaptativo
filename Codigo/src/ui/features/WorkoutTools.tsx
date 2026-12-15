'use client';
import { useEffect, useState } from 'react';
import type { SessionDTO } from '@/types/contracts';
import { resultText } from './SessionSummary';
import { restAlertsEnabled, setRestAlerts } from '@/lib/restAlerts';

export function WorkoutTools() {
  const [alerts, setAlerts] = useState(restAlertsEnabled);
  useEffect(() => {
    const refresh = () => setAlerts(restAlertsEnabled());
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const [keep, setKeep] = useState(false);
  const [hint, setHint] = useState('');
  useEffect(() => {
    if (!keep) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    const acquire = async () => {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const current = await navigator.wakeLock.request('screen');
        if (disposed) await current.release();
        else lock = current;
      } catch {
        setKeep(false);
        setHint('Pantalla activa no disponible en este dispositivo.');
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [keep]);
  async function toggleAlerts() {
    try {
      await setRestAlerts(!alerts);
      const enabled = restAlertsEnabled();
      setAlerts(enabled);
      setHint(
        enabled ? 'Avisos de descanso activos mientras la aplicación esté abierta.' : 'Avisos desactivados.',
      );
    } catch {
      setHint('Revisa la compatibilidad y los permisos de avisos.');
    }
  }
  return (
    <div className="flex flex-wrap gap-2 text-xs text-zinc-300">
      <button
        className="rounded-xl bg-white/5 px-3 py-3 aria-pressed:bg-emerald-800"
        aria-pressed={keep}
        onClick={() => setKeep(!keep)}
      >
        {keep ? '✓ ' : ''}Pantalla activa
      </button>
      <button
        aria-pressed={alerts}
        className="rounded-xl bg-white/5 px-3 py-3 aria-pressed:bg-emerald-800"
        onClick={toggleAlerts}
      >
        {alerts ? '✓ ' : ''}Avisos de descanso
      </button>
      {hint && <p role="status">{hint}</p>}
    </div>
  );
}

export function Share({ session }: { session: SessionDTO }) {
  const [label, setLabel] = useState('Compartir resultados');
  async function share() {
    const s = session.summary;
    if (!s) return;
    const text = [
      'Entrenamiento completado · ' + session.day_label,
      [s.minutes && s.minutes + ' min', s.sets + ' series', s.exercises + ' ejercicios']
        .filter(Boolean)
        .join(' · '),
      resultText(s),
      ...(s.records ?? []).map((n) => '★ ' + n),
    ].join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setLabel('Resumen copiado');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setLabel('No se pudo compartir · Reintentar');
    }
  }
  return (
    <button
      onClick={share}
      className="w-full rounded-xl bg-[var(--accent)] py-3 text-sm font-semibold text-[var(--accent-text)] cursor-pointer transition-all active:scale-[0.98]"
    >
      {label}
    </button>
  );
}
