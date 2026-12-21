import { Onboarding } from '@/ui/tutorial/Onboarding';
import { canPublish } from '@/lib/access';
import { readSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Account } from '@/ui/Account';
import { AppDrawer } from '@/ui/features/AppDrawer';
import { BottomNav } from '@/ui/primitives/BottomNav';
import { TopBar } from '@/ui/primitives/TopBar';
import { TimerProvider } from '@/ui/visuals/DynamicTimerPill';

export default async function MainLayout({ children }: { children: ReactNode }) {
  const session = await readSession();
  if (!session) redirect('/login');
  return (
    <div data-sex={session.sex} className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <Account
        admin={canPublish(session.sub)}
        id={encodeURIComponent(session.sub)}
        rawId={session.sub}
        name={session.name}
        sex={session.sex}
      >
        <TimerProvider>
          <div className="mx-auto min-h-dvh max-w-md px-4 pt-4 pb-28">
            <TopBar />
            {children}
            <AppDrawer />
            <BottomNav />
            <Onboarding />
          </div>
        </TimerProvider>
      </Account>
    </div>
  );
}
