'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { COPY } from '@/config/copy';
import { trainedMuscles } from '@/engines/recovery';
import { ReadinessEngine } from '@/engines';
import { api } from '@/lib/apiClient';
import {
  reviewCount,
  clearReviewed,
  downloadReviewed,
  downloadPending,
  enqueue,
  flush,
  initOfflineSync,
  pendingCount,
} from '@/lib/offlineQueue';
import type { CheckIn, SessionDTO, SetLog } from '@/types/contracts';
import { RecoveryLight } from '@/ui/features/RecoveryLight';
import { DailyCheckIn } from '@/ui/features/DailyCheckIn';
import { ExerciseCard } from '@/ui/features/ExerciseCard';
import { SessionHeader } from '@/ui/features/SessionHeader';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { SessionSummary } from '@/ui/features/SessionSummary';
import { Share, WorkoutTools } from '@/ui/features/WorkoutTools';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';
import { usesPlates, usesSled } from '@/lib/workoutDisplay';
import { Plates } from '@/ui/features/Plates';

export default function HoyPage() {
  const timer = useRestTimer();
  const [dayParam, setDayParam] = useState<string | null>(null);
  const path = dayParam ? `/api/session?day=${encodeURIComponent(dayParam)}` : '/api/session';
  const { data: session, loading, error, mutate, refetch } = useApi<SessionDTO>(path);

  const [extras, setExtras] = useState<{ date: string; hot?: boolean; holiday?: string }>();
  const date = session?.date;
  useEffect(() => {
    if (!date || !navigator.onLine) return;
    const controller = new AbortController();
    const opts = { signal: controller.signal, priority: 'low' as const };
    const timer = setTimeout(() => {
      void api<{ hot: boolean } | null>('/api/proxy/weather', opts).then((res) => {
        if (!controller.signal.aborted && res.ok && res.data?.hot)
          setExtras((prev) => ({ ...prev, date, hot: true }));
      });
      void api<string | null>('/api/proxy/holidays?date=' + date, opts).then((res) => {
        if (!controller.signal.aborted && res.ok && res.data)
          setExtras((prev) => ({ ...prev, date, holiday: res.data ?? undefined }));
      });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [date]);

  const [closing, setClosing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(0);
  const [queued, setQueued] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQueued(pendingCount());
      setReviewed(reviewCount());
    }, 0);
    const refreshReview = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('gym.review:')) setReviewed(reviewCount());
    };
    window.addEventListener('storage', refreshReview);
    const stop = initOfflineSync((res) => {
      setQueued(res.remaining);
      setReviewed(reviewCount());
      setActionError(res.reviewed && !res.remaining ? null : (res.error ?? null));
      if (!res.remaining) void refetch();
    });
    return () => {
      window.removeEventListener('storage', refreshReview);
      window.clearTimeout(t);
      stop();
    };
  }, [refetch]);

  const sendOrQueue = async (mutationId: string, url: string, method: 'PATCH' | 'POST', body: unknown) => {
    try {
      setQueued(
        enqueue({ id: mutationId, url, method, body: { ...(body as object), run_id: session?.run_id } }),
      );
    } catch {
      setActionError('No se guardó el registro. Revisa el almacenamiento y vuelve a intentar.');
      await refetch();
      return;
    }
    const result = await flush();
    setQueued(result.remaining);
    setReviewed(reviewCount());
    if (result.reviewed && !result.remaining) void refetch();
    setActionError(result.reviewed && !result.remaining ? null : (result.error ?? null));
    return result;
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

  const closedInfo = session.closed
    ? { status: session.status ?? 'solid', message: 'Sesión sincronizada.' }
    : null;
  const totalSets = session.items.reduce((acc, it) => acc + it.prediction.sets, 0);
  const trained = trainedMuscles(session.items);
  const sled = session.items.some((i) => usesSled(i.name));
  const doneSets = session.items.reduce((acc, it) => acc + it.done.length, 0);

  const handleSet = (exId: string, set: SetLog) => {
    mutate((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.ex_id === exId
                ? {
                    ...it,
                    done: [...it.done.filter((s) => s.id !== set.id), set].sort(
                      (a, b) => a.set_idx - b.set_idx,
                    ),
                  }
                : it,
            ),
          }
        : prev,
    );
    void sendOrQueue(set.id, '/api/session', 'PATCH', {
      action: 'set',
      date: session.date,
      day_key: session.day_key,
      set,
    }).then((result) => {
      if (session.closed && result && !result.remaining) void refetch();
    });
  };

  const handleSwap = async (fromId: string, toId: string, permanent: boolean) => {
    const target = session.items.find((it) => it.ex_id === fromId);
    const origId = target?.original_ex_id ?? fromId;
    const res = await api<{ ok: boolean }>('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'edit',
        edit: { type: 'swap', ex_id: origId, to: toId, permanent },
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
    mutate((prev) => (prev ? { ...prev, status: out.status, checkin } : prev));
    void sendOrQueue(`checkin-${session.date}-${session.day_key}`, '/api/session', 'PATCH', {
      action: 'checkin',
      date: session.date,
      day_key: session.day_key,
      checkin,
    });
  };

  const handleClose = async () => {
    timer.skip();
    setClosing(true);
    setActionError(null);
    const result = await sendOrQueue('close', '/api/session', 'PATCH', {
      action: 'close',
      date: session.date,
      day_key: session.day_key,
    });
    if (result && !result.remaining) {
      await refetch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setClosing(false);
  };

  const clearReview = () => {
    try {
      clearReviewed((count) =>
        window.confirm(
          '¿Descartar ' +
            count +
            ' ' +
            (count === 1 ? 'registro revisado' : 'registros revisados') +
            ' de esta cuenta en este dispositivo? Si necesitas una copia, cancela y exporta el JSON primero. Los pendientes se conservan.',
        ),
      );
    } catch {
      setActionError('No se pudo limpiar la bandeja. Revisa el almacenamiento del dispositivo.');
    } finally {
      setReviewed(reviewCount());
    }
  };
  const pendingNotice = (
    <>
      {queued > 0 && (
        <p className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]">
          {queued} {queued === 1 ? 'registro guardado' : 'registros guardados'} en este dispositivo.{' '}
          <button
            className="underline"
            onClick={async () => {
              const res = await flush();
              setQueued(res.remaining);
              setReviewed(reviewCount());
              setActionError(res.reviewed && !res.remaining ? null : (res.error ?? null));
              if (!res.remaining) await refetch();
            }}
          >
            Sincronizar
          </button>
          <button className="ml-3 underline" onClick={downloadPending}>
            Exportar pendientes
          </button>
        </p>
      )}
      {reviewed > 0 && (
        <p role="status" className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-200">
          {reviewed} {reviewed === 1 ? 'registro por revisar' : 'registros por revisar'} ·{' '}
          <button type="button" className="min-h-10 underline" onClick={downloadReviewed}>
            Exportar JSON
          </button>
          <button type="button" className="ml-3 min-h-10 underline" onClick={clearReview}>
            Limpiar revisados
          </button>
        </p>
      )}

      {actionError && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {actionError}
        </p>
      )}
    </>
  );
  if (session.plan_finished || session.items.length === 0) {
    return (
      <main className="space-y-4">
        {pendingNotice}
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
        session={extras?.date === session.date ? { ...session, extras } : session}
        doneSets={doneSets}
        totalSets={totalSets}
        onSelectDay={(dk) => {
          timer.skip();
          setDayParam(dk === session.sibling_days[0] ? null : dk);
        }}
      />

      {pendingNotice}
      {closedInfo ? (
        <SessionSummary session={session} actions={<Share session={session} />} />
      ) : (
        <WorkoutTools />
      )}
      {!closedInfo && (
        <p className="text-xs text-zinc-400">
          ≈{' '}
          {Math.ceil(
            session.items.reduce(
              (t, it) => t + Math.max(0, it.prediction.sets - it.done.length) * (45 + it.plan.rest_s),
              0,
            ) / 60,
          )}{' '}
          min restantes · {queued ? 'Sincronización pendiente' : 'Sin pendientes'}
        </p>
      )}
      {session.correctable && (
        <p className="text-xs text-zinc-400">
          Abre un ejercicio y toca una serie para corregirla. Disponible en tu último cierre durante 24 h.
        </p>
      )}
      {session.editable && (
        <DailyCheckIn
          key={session.date + session.day_key + JSON.stringify(session.checkin)}
          initial={session.checkin}
          onSave={handleCheckIn}
        />
      )}

      {(!closedInfo || (session.optional_pm && session.day_key !== session.optional_pm)) && (
        <RecoveryLight session={session} />
      )}
      <section className="space-y-3" aria-label="Ejercicios de hoy">
        {session.items.map((item) => (
          <ExerciseCard
            key={[session.run_id, session.date, session.day_key, item.ex_id].join(':')}
            item={item}
            muscleTrained={trained.has(item.chip)}
            correctable={session.correctable}
            disabled={!session.editable || Boolean(closedInfo) || closing}
            onSet={(s) => handleSet(item.ex_id, s)}
            onStep={async (step) => {
              const res = await api('/api/plans', {
                method: 'PATCH',
                body: JSON.stringify({ action: 'edit', edit: { type: 'step', ex_id: item.ex_id, step } }),
              });
              if (res.ok) await refetch();
              else setActionError(res.error.message);
            }}
            onUndo={(s) => {
              mutate((prev) =>
                prev
                  ? {
                      ...prev,
                      items: prev.items.map((it) => ({ ...it, done: it.done.filter((x) => x.id !== s.id) })),
                    }
                  : prev,
              );
              void sendOrQueue('undo-' + s.id, '/api/session', 'PATCH', {
                action: 'undo',
                day_key: session.day_key,
                date: session.date,
                id: s.id,
              });
            }}
            onSwap={handleSwap}
          />
        ))}
      </section>

      {!closedInfo && session.items.some((i) => usesPlates(i.name)) && (
        <Plates key={session.day_key + String(sled)} sled={sled} />
      )}
      {!closedInfo && (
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
