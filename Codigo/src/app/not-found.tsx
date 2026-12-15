import Link from 'next/link';
import { Button } from '@/ui/primitives/Button';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm text-[var(--muted)]">No encontramos esa pantalla.</p>
      <Link href="/hoy">
        <Button>Volver a Hoy</Button>
      </Link>
    </main>
  );
}
