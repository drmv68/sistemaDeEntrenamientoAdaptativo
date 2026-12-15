'use client';
import { CalendarRange, Dumbbell, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { COPY } from '@/config/copy';

const TABS = [
  { href: '/hoy', label: COPY.nav.hoy, Icon: Dumbbell },
  { href: '/progreso', label: COPY.nav.progreso, Icon: TrendingUp },
  { href: '/planes', label: COPY.nav.planes, Icon: CalendarRange },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--nav-bg)] backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-3 py-1.5">
        {TABS.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-h-[46px] min-w-[84px] flex-col items-center justify-center gap-0.5 rounded-2xl px-4 py-1 text-xs transition-all duration-150 ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon size={19} strokeWidth={active ? 2.1 : 1.75} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
