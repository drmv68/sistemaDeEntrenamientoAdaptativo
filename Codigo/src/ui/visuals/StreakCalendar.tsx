'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import type { Readiness } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { STATE_COLOR } from '@/ui/tokens/theme';

export interface StreakCalendarProps {
  streak: { date: string; status: Readiness | 'rest' }[];
}

export function StreakCalendar({ streak }: StreakCalendarProps) {
  const [selected, setSelected] = useState<{ date: string; status: Readiness | 'rest' } | null>(
    streak[streak.length - 1] ?? null,
  );

  // Agrupamos en 12 columnas de 7 días (84 días)
  const cells = streak.slice(-84);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
          {(['fire', 'solid', 'tired', 'rest'] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: STATE_COLOR[k] }} />
              {k === 'fire' ? 'Fire' : k === 'solid' ? 'Sólido' : k === 'tired' ? 'Cansado' : 'Descanso'}
            </span>
          ))}
        </div>

        {selected && (
          <SmartDisclosure
            title={selected.date}
            trigger={
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#E4E4E7]">
                {selected.date} · {COPY.status[selected.status]}
              </span>
            }
            simple={() => (
              <p>
                {selected.date}: {COPY.statusHint[selected.status]}
              </p>
            )}
            tech={() => (
              <p>Estado clasificado: {selected.status} (últimos 84 días en ventana móvil).</p>
            )}
          />
        )}
      </div>

      <div className="grid grid-flow-col grid-rows-7 gap-1.5 overflow-x-auto pb-1">
        {cells.map((c, idx) => {
          const active = selected?.date === c.date;
          return (
            <button
              key={`${c.date}-${idx}`}
              type="button"
              aria-label={`${c.date} ${COPY.status[c.status]}`}
              onClick={() => setSelected(c)}
              className={`h-3 w-3 rounded-[3px] transition-transform duration-150 cursor-pointer ${
                active ? 'ring-1 ring-white scale-110' : 'hover:scale-110'
              }`}
              style={{ backgroundColor: STATE_COLOR[c.status] }}
            />
          );
        })}
      </div>
    </div>
  );
}
