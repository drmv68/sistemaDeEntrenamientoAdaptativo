'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { COPY } from '@/config/copy';
import { ReadinessEngine } from '@/engines';
import { api } from '@/lib/apiClient';
import { enqueue, initOfflineSync, pendingCount } from '@/lib/offlineQueue';
import type { CheckIn, Readiness, SessionDTO, SetLog } from '@/types/contracts';
import { DailyCheckIn } from '@/ui/features/DailyCheckIn';
import { ExerciseCard } from '@/ui/features/ExerciseCard';
import { SessionHeader } from '@/ui/features/SessionHeader';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { StatusPill } from '@/ui/primitives/StatusPill';

const RETRY_CODES = new Set(['network', 'timeout', 'http_500', 'http_502', 'http_503', 'http_504']);

export default function HoyPage() {
  const [dayParam, setDayParam] = useState<string | null>(null);
  const path = dayParam ? `/api/session?day=${encodeURIComponent(dayParam)}` : '/api/session';
  const { data: session, loading, error, mutate, refetch } = useApi<SessionDTO>(path);

  const [closedInfo, setClosedInfo] = useState<{ status: Readiness; message: string } | null>(null);
  const [closing, setClosing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [queued, setQueued] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => setQueued(pendingCount()), 0);
    const stop = initOfflineSync((res) => {
      setQueued(res.remaining);
      void refetch();
    });
    return () => {
      window.clearTimeout(t);
      stop();
    };
  }, [refetch]);

  const sendOrQueue = async (
    mutationId: string,
    url: string,
    method: 'PATCH' | 'POST',
    body: unknown,
  ) => {
    const res = await api<unknown>(url, { method, body: JSON.stringify(body) });
    if (!res.ok) {
      if (RETRY_CODES.has(res.error.code)) {
        setQueued(enqueue({ id: mutationId, url, method, body }));
      } else {
        setActionError(res.error.message);
      }
    } else {
      setActionError(null);
    }
    return res;
  };

  if (loading && !session) {
    return (
      <main className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-12" />
        <Skeleton className="h-44" />
        <Skeleton className="h-44" />
      </main>
    );
  }

  if (!session) {
    return (
      <main className="space-y-4">
        <Card className="space-y-3 py-8 text-center">
          <p className="text-sm font-medium">{error ?? COPY.errors.offline}</p>
          <Button onClick={() => void refetch()}>Reintentar</Button>
        </Card>
      </main>
    );
  }

  const totalSets = session.items.reduce((acc, it) => acc + it.prediction.sets, 0);
  const doneSets = session.items.reduce((acc, it) => acc + it.done.length, 0);

  const handleSet = (exId: string, set: SetLog) => {
    mutate((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.ex_id === exId ? { ...it, done: [...it.done, set] } : it,
            ),
          }
        : prev,
    );
    void sendOrQueue(set.id, '/api/session', 'PATCH', {
      action: 'set',
      date: session.date,
      day_key: session.day_key,
      set,
    });
  };

  const handleSwap = async (fromId: string, toId: string) => {
    const target = session.items.find((it) => it.ex_id === fromId);
    const origId = target?.original_ex_id ?? fromId;
    const res = await api<{ ok: boolean }>('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'edit',
        edit: { type: 'swap', ex_id: origId, to: toId },
      }),
    });
    if (res.ok) {
      await refetch();
    } else {
      setActionError(res.error.message);
    }
  };

  const handleCheckIn = (checkin: CheckIn) => {
    const r = new ReadinessEngine();
    const out = r.compute({ checkin, perf: [] });
    r.dispose();
    mutate((prev) => (prev ? { ...prev, status: out.status } : prev));
    void sendOrQueue(`checkin-${session.date}-${session.day_key}`, '/api/session', 'PATCH', {
      action: 'checkin',
      date: session.date,
      day_key: session.day_key,
      checkin,
    });
  };

  const handleClose = async () => {
    setClosing(true);
    setActionError(null);
    const res = await api<{ status: Readiness; next: { deload_triggered: boolean; message: string } }>(
      '/api/session',
      {
        method: 'PATCH',
        body: JSON.stringify({ action: 'close', date: session.date, day_key: session.day_key }),
      },
    );
    setClosing(false);
    if (res.ok) {
      setClosedInfo({ status: res.data.status, message: res.data.next.message });
      mutate((prev) => (prev ? { ...prev, status: res.data.status } : prev));
    } else if (RETRY_CODES.has(res.error.code)) {
      setQueued(
        enqueue({
          id: `close-${session.date}-${session.day_key}`,
          url: '/api/session',
          method: 'PATCH',
          body: { action: 'close', date: session.date, day_key: session.day_key },
        }),
      );
      setClosedInfo({
        status: session.status ?? 'solid',
        message: 'Guardado sin conexión. Se sincronizará al volver la red.',
      });
    } else {
      setActionError(res.error.message);
    }
  };

  if (session.plan_finished || session.items.length === 0) {
    return (
      <main className="space-y-4">
        <Card className="space-y-3 text-center py-8">
          <h1 className="text-lg font-semibold">
            {session.plan_finished ? COPY.session.noPlan : COPY.session.restDay}
          </h1>
          <p className="text-xs text-[#A1A1AA]">{COPY.statusHint.rest}</p>
          <Link href="/planes" className="inline-block">
            <Button>{COPY.nav.planes}</Button>
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="space-y-4">
      <SessionHeader
        session={session}
        doneSets={doneSets}
        totalSets={totalSets}
        onSelectDay={(dk) => setDayParam(dk)}
      />

      {queued > 0 && (
        <p className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]">
          {queued} {queued === 1 ? 'registro guardado' : 'registros guardados'} localmente sin conexión. Se enviarán solos al reconectar.
        </p>
      )}

      {actionError && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {actionError}
        </p>
      )}

      <DailyCheckIn onSave={handleCheckIn} />

      <section className="space-y-3" aria-label="Ejercicios de hoy">
        {session.items.map((item) => (
          <ExerciseCard
            key={item.ex_id}
            item={item}
            disabled={!session.editable || Boolean(closedInfo)}
            onSet={(s) => handleSet(item.ex_id, s)}
            onSwap={handleSwap}
          />
        ))}
      </section>

      {closedInfo ? (
        <Card state={closedInfo.status} className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Sesión guardada</p>
            <p className="text-xs text-[#A1A1AA]">{closedInfo.message}</p>
          </div>
          <StatusPill status={closedInfo.status} />
        </Card>
      ) : (
        <Button
          full
          size="lg"
          disabled={doneSets === 0 || closing || !session.editable}
          onClick={() => void handleClose()}
        >
          {closing ? 'Guardando...' : COPY.session.finish}
        </Button>
      )}
    </main>
  );
}
