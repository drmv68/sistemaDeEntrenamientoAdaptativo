'use client';
import { MapPin, Menu, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { YUYU_ACCOUNT_ID } from '@/config/constants';
import { readGeoPref, requestLocationGreeting, resolveGreeting, type GeoPref } from '@/lib/greeting';
import { UI_EVENTS, useAccount } from '@/ui/Account';

export function TopBar() {
  const { id, rawId, name, sex, setDrawerOpen } = useAccount();
  const [geo, setGeo] = useState<GeoPref>(() => readGeoPref(id));
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const sync = () => setGeo(readGeoPref(id));
    window.addEventListener(UI_EVENTS.geoUpdated, sync);
    return () => window.removeEventListener(UI_EVENTS.geoUpdated, sync);
  }, [id]);

  const greeting = resolveGreeting(name, geo);
  const isYuyu = rawId === YUYU_ACCOUNT_ID;
  const initial = (name.trim()[0] ?? 'A').toUpperCase();

  const enableLocation = async () => {
    if (asking) return;
    setAsking(true);
    try {
      const next = await requestLocationGreeting(id);
      setGeo(next);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="mb-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display truncate text-lg font-semibold tracking-tight text-[var(--text)]">
            {greeting.phrase}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--muted)]">
            <MapPin size={11} className="shrink-0 opacity-75" aria-hidden="true" />
            <span>Hora de {greeting.zoneLabel}</span>
            {!greeting.personalized && (
              <button
                type="button"
                onClick={() => void enableLocation()}
                disabled={asking}
                className="ml-1 rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:bg-[var(--surface-hi)] transition-colors cursor-pointer"
              >
                {asking ? 'Ubicando…' : 'Usar mi ubicación'}
              </button>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isYuyu && (
            <span
              className="yuyu-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium tracking-tight"
              title="Detalle especial"
            >
              <Sparkles size={11} className="text-[#DB2777]" aria-hidden="true" />
              <span>Pelinegra hermosa</span>
            </span>
          )}

          <button
            type="button"
            aria-label="Abrir menú lateral"
            onClick={() => setDrawerOpen(true)}
            className="flex h-10 items-center gap-2 rounded-full border border-[var(--border-hi)] bg-[var(--card)] pl-1.5 pr-3 text-xs font-medium text-[var(--text)] shadow-sm transition-transform active:scale-95 cursor-pointer"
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
    </div>
  );
}
