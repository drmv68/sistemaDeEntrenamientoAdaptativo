import type { ReactNode } from 'react';
import { BottomNav } from '@/ui/primitives/BottomNav';

export default function MainLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-28">
      {children}
      <BottomNav />
    </div>
  );
}
