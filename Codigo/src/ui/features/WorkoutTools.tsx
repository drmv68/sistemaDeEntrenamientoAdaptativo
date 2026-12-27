'use client';
import { completion } from '@/lib/sessionCompletion';
import { useState } from 'react';
import type { SessionDTO } from '@/types/contracts';
import { resultText } from './SessionSummary';
export function Share({ session }: { session: SessionDTO }) {
  const [label, setLabel] = useState('Compartir resultados');
  async function share() {
    const s = session.summary;
    if (!s) return;
    const progress = completion(session);
    const text = [
      progress.title + ' · ' + session.day_label,
      [s.minutes && s.minutes + ' min', progress.label, s.exercises + ' ejercicios']
        .filter(Boolean)
        .join(' · '),
      ...(session.items.every(i => i.home) ? [] : [resultText(s)]),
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
