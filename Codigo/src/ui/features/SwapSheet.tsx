'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';

export interface SwapSheetProps {
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  substitutes: { id: string; name: string }[];
  onSwap: (toExId: string, permanent: boolean) => void;
}

export function SwapSheet({ open, onClose, exerciseName, substitutes, onSwap }: SwapSheetProps) {
  const [permanent, setPermanent] = useState(false);
  return (
    <BottomSheet open={open} onClose={onClose} title={`Cambiar ${exerciseName}`}>
      <div className="space-y-3">
        <p className="text-xs text-[#A1A1AA]">
          {COPY.session.busy}: elige un equivalente directo para este músculo.
        </p>
        <div className="flex gap-2">
          {['Solo hoy', 'Siempre en este plan'].map((label, i) => (
            <button
              key={i}
              aria-pressed={permanent === Boolean(i)}
              className="rounded-xl bg-white/5 p-3 text-xs aria-pressed:bg-emerald-800"
              onClick={() => setPermanent(Boolean(i))}
            >
              {label}
            </button>
          ))}
        </div>
        {substitutes.length === 0 ? (
          <p className="text-xs text-[#71717A]">Este ejercicio no tiene sustitutos configurados.</p>
        ) : (
          <div className="space-y-2">
            {substitutes.map((sub) => (
              <Button
                key={sub.id}
                variant="ghost"
                full
                className="justify-between"
                onClick={() => {
                  onSwap(sub.id, permanent);
                  setPermanent(false);
                  onClose();
                }}
              >
                <span>{sub.name}</span>
                <span className="text-xs text-[#10B981]">Usar</span>
              </Button>
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
