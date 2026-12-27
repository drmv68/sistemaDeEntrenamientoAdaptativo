import Link from 'next/link';
import { CalibrationForm } from '@/ui/features/CalibrateSheet';
export default function CalibrationPage() {
  return (
    <main className="space-y-4">
      <Link className="inline-flex min-h-11 items-center text-sm text-[var(--accent)]" href="/planes">
        ← Planes
      </Link>
      <h1 className="font-display text-2xl font-semibold">Calibrar fuerza</h1>
      <p className="text-sm text-[var(--muted)]">
        Una serie que ya hiciste nos ayuda a elegir tu peso inicial. No necesitas intentar tu máximo.
      </p>
      <CalibrationForm />
    </main>
  );
}
