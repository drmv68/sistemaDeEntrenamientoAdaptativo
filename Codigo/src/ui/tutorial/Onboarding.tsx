'use client';
import { Component, type ReactNode, useCallback, useEffect, useState, lazy, Suspense, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAccount } from '@/ui/Account';
import { api } from '@/lib/apiClient';
import { readPref, writePref } from '@/lib/clientPrefs';
import type { PlanGoal } from '@/types/contracts';

class GuideBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const Practice = lazy(() => import('./Practice'));
type Status = 'done' | 'skipped';
type Context = { status?: Status; plan: boolean; experienced: boolean; goal?: PlanGoal; home?: boolean };
type Visit = { manual: boolean; context?: Context };

export function Onboarding() {
  const { id } = useAccount();
  return (
    <GuideBoundary key={id}>
      <Guide scope={'gym.tutorial_v1:' + id} />
    </GuideBoundary>
  );
}

function Guide({ scope }: { scope: string }) {
  const path = usePathname();
  const router = useRouter();
  const [visit, setVisit] = useState<Visit | null>(null);
  const pending = scope + ':pending';
  const offered = scope + ':offered';
  const manual = useRef(false);
  const writing = useRef(false);

  const retry = useCallback(() => {
    const status = readPref<Status>(pending);
    if (!status || writing.current) return;
    writing.current = true;
    void api('/api/tutorial', { method: 'POST', body: JSON.stringify({ status }) }).then((r) => {
      writing.current = false;
      if (r.ok && readPref(pending) === status) writePref(pending, undefined);
    });
  }, [pending]);

  useEffect(() => {
    let live = true;
    retry();
    // A manual replay also works offline and never changes the original choice.
    function repeat() {
      manual.current = true;
      const replay = { manual: true };
      setVisit(replay);
      void api<Context>('/api/tutorial').then(r => {
        if (live && r.ok) setVisit(current => current === replay ? { ...replay, context: r.data } : current);
      });
    }
    window.addEventListener('online', retry);
    window.addEventListener('gym:guide', repeat);
    if (path === '/hoy' && !readPref(scope) && !readPref(offered) && !manual.current) {
      void api<Context>('/api/tutorial').then(r => {
        if (!live || manual.current || !r.ok || readPref(scope) || readPref(offered)) return;
        if (r.data.status || r.data.experienced) {
          writePref(scope, r.data.status ?? 'existing');
        } else if (!document.querySelector('dialog[open],[role="dialog"]')) {
          setVisit({ manual: false, context: r.data });
        }
      });
    }
    return () => {
      live = false;
      window.removeEventListener('online', retry);
      window.removeEventListener('gym:guide', repeat);
    };
  }, [scope, retry, offered, path]);

  if (!visit) return null;
  function exit(status: Status) {
    setVisit(null);
    if (visit?.manual) return;
    if (!readPref(scope)) {
      writePref(scope, status);
      writePref(pending, status);
      retry();
    }
    if (status === 'done' && visit?.context?.plan === false) router.push('/planes');
  }
  return (
    <Suspense fallback={<p role="status" className="text-sm">Preparando tu guía…</p>}>
      <Practice
        manual={visit.manual}
        home={visit.context?.home}
        goal={visit.context?.goal}
        plan={visit.context?.plan}
        offeredKey={visit.manual ? undefined : offered}
        exit={exit}
      />
    </Suspense>
  );
}
