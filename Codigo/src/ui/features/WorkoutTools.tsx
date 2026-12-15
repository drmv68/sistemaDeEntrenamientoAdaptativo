'use client';
import { useState } from 'react';
import type { SessionDTO } from '@/types/contracts';
import { resultText } from './SessionSummary';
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
