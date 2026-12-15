'use client';
import type { Sex } from '@/types/contracts';

/**
 * Carga canvas-confetti bajo demanda (~3.5 KB) únicamente al cerrar sesión o lograr récord.
 * Cero peso en el bundle inicial.
 */
export async function celebrate(sex: Sex, intensity: 'session' | 'record' = 'session'): Promise<void> {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    const mod = await import('canvas-confetti');
    const confetti = mod.default;
    const colors =
      sex === 'F'
        ? ['#EC4899', '#A855F7', '#FBBF24', '#F472B6']
        : ['#10B981', '#F59E0B', '#38BDF8', '#34D399'];
    void confetti({
      particleCount: intensity === 'record' ? 75 : 48,
      spread: intensity === 'record' ? 72 : 58,
      startVelocity: 30,
      origin: { y: 0.72 },
      colors,
      disableForReducedMotion: true,
    });
  } catch {
    /* Silencioso si falla en navegadores sin canvas */
  }
}
