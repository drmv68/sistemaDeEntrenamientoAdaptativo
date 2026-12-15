'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from './Button';

type Prompt = { title: string; message: string; accept: string };
export type Ask = (prompt: Prompt) => Promise<boolean>;
const ConfirmContext = createContext<Ask>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmSheet({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const resolve = useRef<((answer: boolean) => void) | null>(null);
  const ask = useCallback<Ask>(
    (next) =>
      new Promise((done) => {
        if (resolve.current) {
          done(false);
          return;
        }
        resolve.current = done;
        setPrompt(next);
      }),
    [],
  );
  function finish(answer: boolean) {
    resolve.current?.(answer);
    resolve.current = null;
    setPrompt(null);
  }
  useEffect(
    () => () => {
      resolve.current?.(false);
      resolve.current = null;
    },
    [],
  );
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {prompt && (
        <BottomSheet open onClose={() => finish(false)} title={prompt.title}>
          <p className="mb-5 text-sm leading-relaxed text-[var(--text-soft)]">{prompt.message}</p>
          <div className="flex gap-3">
            <Button full variant="ghost" onClick={() => finish(false)}>
              Cancelar
            </Button>
            <Button full variant="danger" onClick={() => finish(true)}>
              {prompt.accept}
            </Button>
          </div>
        </BottomSheet>
      )}
    </ConfirmContext.Provider>
  );
}
