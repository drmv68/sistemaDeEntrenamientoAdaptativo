'use client';
import { COPY } from '@/config/copy';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';

export interface SwapSheetProps {
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  substitutes: { id: string; name: string }[];
  onSwap: (toExId: string) => void;
}

export function SwapSheet({
  open,
  onClose,
  exerciseName,
  substitutes,
  onSwap,
}: SwapSheetProps) {
  return (
    <BottomSheet open={open} onClose={onClose} title={`Cambiar ${exerciseName}`}>
      <div className="space-y-3">
        <p className="text-xs text-[#A1A1AA]">
          {COPY.session.busy}: elige un equivalente directo para este músculo.
        </p>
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
                  onSwap(sub.id);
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
