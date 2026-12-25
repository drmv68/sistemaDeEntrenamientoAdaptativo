'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';

export interface SwapSheetProps {
  open: boolean;
  partial?: boolean;
  bodyweight?: boolean;
  onClose: () => void;
  exerciseName: string;
  substitutes: { id: string; name: string; inferred?: boolean }[];
  onSwap: (toExId: string, permanent: boolean) => void;
}

export function SwapSheet({ bodyweight, partial, open, onClose, exerciseName, substitutes, onSwap }: SwapSheetProps) {
  const [permanent, setPermanent] = useState(false);
  return (
    <BottomSheet open={open} onClose={onClose} title={`Cambiar ${exerciseName}`}>
      <div className="space-y-3">
        <p className="text-xs text-[var(--muted)]">
          {bodyweight ? 'Elige una variante que puedas hacer con control.' : COPY.session.busy + ' · Elige una alternativa y comprueba el peso al cambiar.'}
        </p>
        {partial ? (
          <p className="text-xs text-[var(--accent)]">
            Solo cambia lo que falta de este turno. Conservamos las series anteriores.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {['Solo hoy', 'Siempre en este plan'].map((label, i) => {
              const active = permanent === Boolean(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                  onClick={() => setPermanent(Boolean(i))}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        {substitutes.length === 0 ? (
          <p className="text-xs text-[var(--faint)]">Este ejercicio no tiene sustitutos configurados.</p>
        ) : (
          <div className="space-y-2">
            {substitutes.map((sub) => (
              <Button
                key={sub.id}
                disabled={!partial && permanent && Boolean(sub.inferred)}
                variant="ghost"
                full
                className="justify-between"
                onClick={() => {
                  onSwap(sub.id, !partial && !sub.inferred && permanent);
                  setPermanent(false);
                  onClose();
                }}
              >
                <span>{sub.name}{sub.inferred && <small className="block text-[var(--muted)]">Mismo músculo · Solo este turno</small>}</span>
                <span className="text-xs font-semibold text-[var(--accent)]">Usar</span>
              </Button>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
