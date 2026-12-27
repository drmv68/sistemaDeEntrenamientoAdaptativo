import Link from 'next/link';
import { CalibrationView } from '@/ui/features/CalibrateSheet';
export default function CalibrationPage() {
  return (
    <main className="space-y-4">
      <Link className="inline-flex min-h-11 items-center text-sm text-[var(--accent)]" href="/planes">
        ← Planes
      </Link>
      <CalibrationView />
    </main>
  );
}
