'use client';
import { Menu, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { YUYU_ACCOUNT_ID } from '@/config/constants';
import { readGeoPref, resolveGreeting, type GeoPref } from '@/lib/greeting';
import { UI_EVENTS, useAccount } from '@/ui/Account';

export function TopBar() {
  const { id, rawId, name, sex, setDrawerOpen } = useAccount();
  const [geo, setGeo] = useState<GeoPref>(() => readGeoPref(id));

  useEffect(() => {
    const sync = () => setGeo(readGeoPref(id));
    window.addEventListener(UI_EVENTS.geoUpdated, sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener(UI_EVENTS.geoUpdated, sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [id]);

  const greeting = resolveGreeting(name, geo);
  const isYuyu = rawId === YUYU_ACCOUNT_ID;
  const initial = (name.trim()[0] ?? 'A').toUpperCase();

  return (
    <div className="mb-4 space-y-2">
      {isYuyu && (
        <div className="flex justify-end">
          <span
            className="yuyu-pill inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium tracking-tight"
            title="Detalle especial"
          >
            <Sparkles size={10} className="text-[var(--accent)]" aria-hidden="true" />
            <span>Pelinegra hermosa</span>
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display truncate text-lg font-semibold tracking-tight text-[var(--text)]">
            {greeting.phrase}
          </p>
        </div>

        <button
          type="button"
          aria-label="Abrir menú lateral"
          onClick={() => setDrawerOpen(true)}
          className="flex h-10 shrink-0 items-center gap-2 rounded-full border border-[var(--border-hi)] bg-[var(--card)] pl-1.5 pr-3 text-xs font-medium text-[var(--text)] shadow-sm transition-transform active:scale-95 cursor-pointer"
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
              sex === 'F'
                ? 'bg-gradient-to-br from-[#EC4899] via-[#A855F7] to-[#FBBF24] text-white'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
            }`}
          >
            {initial}
          </span>
          <Menu size={15} className="text-[var(--muted)]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
