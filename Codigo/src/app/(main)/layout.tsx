import { canPublish } from '@/lib/access';
import { readSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Account } from '@/ui/Account';
import type { ReactNode } from 'react';
import { BottomNav } from '@/ui/primitives/BottomNav';
import { TimerProvider } from '@/ui/visuals/DynamicTimerPill';

export default async function MainLayout({ children }: { children: ReactNode }) {
  const session = await readSession();
  if (!session) redirect('/login');
  return (
    <Account admin={canPublish(session.sub)} id={encodeURIComponent(session.sub)}>
      <TimerProvider>
        <div className="mx-auto min-h-dvh max-w-md px-4 pt-5 pb-32">
          {children}
          <BottomNav />
        </div>
      </TimerProvider>
    </Account>
  );
}
