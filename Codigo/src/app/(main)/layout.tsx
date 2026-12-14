import type { ReactNode } from 'react';
import { BottomNav } from '@/ui/primitives/BottomNav';
import { TimerProvider } from '@/ui/visuals/DynamicTimerPill';

export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <TimerProvider>
      <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-32">
        {children}
        <BottomNav />
      </div>
    </TimerProvider>
  );
}
