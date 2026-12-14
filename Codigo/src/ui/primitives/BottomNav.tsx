'use client';
import { Logout } from '@/ui/Account';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { COPY } from '@/config/copy';

const TABS = [
  { href: '/hoy', label: COPY.nav.hoy, icon: 'M5 12h14M12 5v14' },
  { href: '/progreso', label: COPY.nav.progreso, icon: 'M4 18V10m6 8V6m6 12v-4m4 4V4' },
  { href: '/planes', label: COPY.nav.planes, icon: 'M4 7h16M4 12h16M4 17h10' },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.07] bg-[#09090B]/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-1.5">
        {TABS.map((t) => {
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex min-h-[44px] min-w-[72px] flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-xs transition-opacity duration-150 ${
                active ? 'text-[#10B981] font-semibold' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d={t.icon} />
              </svg>
              <span>{t.label}</span>
            </Link>
          );
        })}
        <Logout />
      </div>
    </nav>
  );
}
