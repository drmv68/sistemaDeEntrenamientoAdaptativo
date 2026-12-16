'use client';
import { readPref, writePref } from '@/lib/clientPrefs';

import { CalendarClock, Watch } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COPY } from '@/config/copy';
import { refreshDaily } from '@/engines/daily';
import { restStep, SET_SECONDS } from '@/engines/pacing';
import { ReadinessEngine, toWatchSnapshot } from '@/engines';
import { api, account } from '@/lib/apiClient';
import { celebrate } from '@/lib/confetti';
import type { WatchBridgeClient } from '@/lib/watchBridge';
import { sessionKey } from '@/engines/WatchSyncEngine';
import dynamic from 'next/dynamic';
import {
  discardNotice,
  downloadPending,
  downloadReviewed,
  enqueue,
  enqueueWatch,
  onWatchReceipt,
  flush,
  initOfflineSync,
  pendingCount,
  nextNotice,
} from '@/lib/offlineQueue';
import type { CheckIn, SessionDTO, SetLog } from '@/types/contracts';
import { UI_EVENTS, useAccount } from '@/ui/Account';
import { DailyCheckIn } from '@/ui/features/DailyCheckIn';
import { ExerciseCard } from '@/ui/features/ExerciseCard';
import { ExerciseDeck } from '@/ui/features/ExerciseDeck';
import { QuickSessionSheet } from '@/ui/features/QuickSessionSheet';
import { RecoveryLight } from '@/ui/features/RecoveryLight';
import { SessionHeader } from '@/ui/features/SessionHeader';
import { SessionSummary } from '@/ui/features/SessionSummary';
import { WarmupCard } from '@/ui/features/WarmupCard';

import { Share } from '@/ui/features/WorkoutTools';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { useConfirm } from '@/ui/primitives/ConfirmSheet';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';

const WatchSyncSheet = dynamic(() => import('@/ui/features/WatchSyncSheet').then((m) => m.WatchSyncSheet), {
  ssr: false,
});
export default function HoyPage() {
  const { sex, id } = useAccount();
  const ask = useConfirm();
  const { vibrate } = useHaptics();
  const timer = useRestTimer();
  const [dayParam, setDayParam] = useState<string | null>(null);
  const path = dayParam ? `/api/session?day=${encodeURIComponent(dayParam)}` : '/api/session';
  const { data: session, loading, error, mutate, refetch } = useApi<SessionDTO>(path);

  useEffect(() => {
    if (!session?.day_key) return;
    writePref('gym.activeDay:' + id, session.day_key, true);
  }, [session?.day_key, id]);

  // Solo consultamos festivos de Colombia (el clima fue eliminado para reducir ruido y tráfico)
  const [extras, setExtras] = useState<{ date: string; holiday?: string }>();
  const date = session?.date;
  useEffect(() => {
    if (!date || !navigator.onLine) return;
    const controller = new AbortController();
    const opts = { signal: controller.signal, priority: 'low' as const };
    const t = setTimeout(() => {
      void api<string | null>('/api/proxy/holidays?date=' + date, opts).then((res) => {
        if (!controller.signal.aborted && res.ok && res.data)
          setExtras({ date, holiday: res.data ?? undefined });
      });
    }, 350);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [date]);

  const [closing, setClosing] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const [hrLive, setHrLive] = useState<{ bpm: number; avg: number; peak: number } | null>(null);
  const [transportLabel, setTransportLabel] = useState('En este dispositivo');
  const [activated, activate] = useState(() => Boolean(readPref('gym.devices:' + id)));
  const [bridgeEpoch, readyBridge] = useState(0);
  const [manualPause, pause] = useState(false);
  const automatic = session?.watch?.auto_sync === true && !manualPause;
  const useBridge = Boolean(
    session?.run_id &&
    (activated || watchOpen || (automatic && typeof window !== 'undefined' && 'Capacitor' in window)),
  );
  const day = session?.day_key,
    cycle = session?.run_id;
  const revision = session?.sync_rev,
    watchState = session?.watch_state;
  const bridgeRef = useRef<WatchBridgeClient | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(nextNotice);
  const [queued, setQueued] = useState(pendingCount);

  useEffect(() => {
    if (reviewed?.key) vibrate('error');
  }, [reviewed?.key, vibrate]);
  useEffect(() => {
    const refreshReview = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('gym.review:')) setReviewed(nextNotice());
    };
    const onGoalUpdated = () => void refetch();
    const onOpenWatch = () => setWatchOpen(true);
    window.addEventListener('storage', refreshReview);
    window.addEventListener(UI_EVENTS.goalUpdated, onGoalUpdated);
    window.addEventListener(UI_EVENTS.profileUpdated, onGoalUpdated);
    window.addEventListener(UI_EVENTS.openWatch, onOpenWatch);
    if (location.hash === '#reloj') {
      window.setTimeout(() => setWatchOpen(true), 0);
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    const stop = initOfflineSync((res) => {
      setQueued(res.remaining);
      setReviewed(nextNotice());
      setActionError(res.reviewed && !res.remaining ? null : (res.error ?? null));
      if (!res.remaining) void refetch();
    });
    return () => {
      window.removeEventListener('storage', refreshReview);
      window.removeEventListener(UI_EVENTS.goalUpdated, onGoalUpdated);
      window.removeEventListener(UI_EVENTS.profileUpdated, onGoalUpdated);
      window.removeEventListener(UI_EVENTS.openWatch, onOpenWatch);
      stop();
    };
  }, [refetch]);

  useEffect(() => {
    if (!id || !useBridge) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('@/lib/watchBridge').then(({ WatchBridgeClient, rememberLink }) => {
      if (cancelled) return;
      activate(true);
      const bridge = new WatchBridgeClient(id, {
        onReady: () => readyBridge((n) => n + 1),
        onLink: setTransportLabel,
        onHeartRate: (hr) => setHrLive(hr),
        onEvents: (events) => {
          if (!events.length) return;
          try {
            setQueued(enqueueWatch(events, id));
            void flush().then((result) => {
              setQueued(result.remaining);
              setReviewed(nextNotice());
              if (!result.remaining) void refetch();
            });
          } catch {
            setActionError('El reloj conservará los registros. Revisa el espacio del móvil.');
          }
        },
      });
      bridgeRef.current = bridge;
      const unsubscribe = onWatchReceipt((r) => {
        void bridge.acknowledge(r).catch(() => setTransportLabel('Aviso pendiente'));
      });
      void bridge
        .connect()
        .then(async () => {
          if (cancelled) return;
          readyBridge((n) => n + 1);
          const link = await bridge.status();
          if (link?.connected && !cancelled) {
            rememberLink(id, 'native', link.name ?? 'Reloj enlazado');
            setTransportLabel(link.name ?? 'Reloj enlazado');
          }
        })
        .catch(() => setTransportLabel('Revisa el enlace con el reloj'));
      stop = () => {
        unsubscribe();
        bridge.dispose();
        bridgeRef.current = null;
      };
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [id, refetch, useBridge]);

  const [adjusted, setAdjusted] = useState<{ key: string; until: number }>();
  const syncedTimer = useRef('');
  const watchSnapshot = useMemo(() => {
    if (!session || !useBridge) return null;
    const snap = toWatchSnapshot(session);
    snap.session_id = sessionKey(decodeURIComponent(id), snap);
    if (adjusted && adjusted.key === snap.session_id + ':' + snap.rest_set && snap.editable)
      snap.rest_until = adjusted.until;
    return snap;
  }, [session, id, useBridge, adjusted]);
  useEffect(() => {
    if (!watchSnapshot?.rest_set) return;
    const key = watchSnapshot.session_id + ':' + watchSnapshot.rest_set;
    const change = (e: Event) => setAdjusted({ key, until: (e as CustomEvent<number>).detail });
    const seconds = Math.ceil(((watchSnapshot.rest_until ?? 0) - Date.now()) / 1000);
    if (syncedTimer.current !== key && seconds > 0 && seconds <= 900) timer.start(seconds);
    syncedTimer.current = key;
    window.addEventListener('gym:rest', change);
    return () => window.removeEventListener('gym:rest', change);
  }, [watchSnapshot, timer]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    bridge?.setAutomatic(automatic);
    if (automatic) void bridge?.reconnect().catch(() => setTransportLabel('Sensor fuera de alcance'));
    if (!automatic || !bridge || !watchSnapshot || queued || reviewed) return;
    const push = () => {
      if (!document.hidden && !pendingCount())
        void bridge.publishSnapshot(watchSnapshot).catch(() => setTransportLabel('Enlace pendiente'));
    };
    const handle = window.setTimeout(push, 180);
    document.addEventListener('visibilitychange', push);
    window.addEventListener('online', push);
    return () => {
      clearTimeout(handle);
      document.removeEventListener('visibilitychange', push);
      window.removeEventListener('online', push);
    };
  }, [automatic, bridgeEpoch, watchSnapshot, queued, reviewed]);

  // Solo el propietario puede consultar la versión. Ningún registro viaja por un canal público.
  useEffect(() => {
    if (!automatic || !useBridge || !date || !cycle || !day || session?.closed || queued) return;
    const params = new URLSearchParams({ date, day, run: cycle, format: 'revision' });
    const ac = new AbortController();
    let busy = false;
    const check = async () => {
      if (busy || document.hidden || !navigator.onLine || pendingCount()) return;
      busy = true;
      const result = await api<{ rev: number; state: string }>('/api/watch?' + params, { signal: ac.signal });
      if (
        result.ok &&
        !ac.signal.aborted &&
        (result.data.rev !== revision || result.data.state !== watchState)
      )
        await refetch();
      busy = false;
    };
    const timer = setInterval(() => void check(), watchOpen ? 6500 : 30000);
    return () => {
      clearInterval(timer);
      ac.abort();
    };
  }, [
    automatic,
    useBridge,
    date,
    cycle,
    day,
    session?.closed,
    queued,
    revision,
    watchState,
    refetch,
    watchOpen,
  ]);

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
    setReviewed(nextNotice());
    if (!result.remaining) void refetch();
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

  const closedInfo = Boolean(session.closed);
  const doneSets = session.items.reduce((acc, it) => acc + it.done.length, 0);
  const totalSets = session.items.reduce((acc, it) => acc + it.prediction.sets, 0);

  const handleSet = (exId: string, set: SetLog) => {
    setActionError(null);
    const hr = set.revision === undefined ? bridgeRef.current?.currentSetHr() : undefined;
    const enrichedSet: SetLog = hr?.hr_avg ? { ...hr, ...set } : set;
    if (set.revision === undefined)
      bridgeRef.current?.endSet(Date.parse(set.done_at), (value) => {
        if (account !== id) return;
        try {
          setQueued(
            enqueue({
              id: 'pulse-' + set.id,
              url: '/api/watch',
              method: 'PATCH',
              body: {
                action: 'recovery',
                value,
                id: set.id,
                done_at: set.done_at,
                date: session.date,
                day_key: session.day_key,
                run_id: session.run_id,
              },
            }),
          );
          void flush().then((res) => {
            setQueued(res.remaining);
            setReviewed(nextNotice());
          });
        } catch {
          setActionError('No se guardó la lectura de pulso.');
        }
      });
    mutate((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.ex_id === exId
                ? {
                    ...it,
                    done: [
                      ...it.done.filter((s) => s.id !== enrichedSet.id),
                      { ...enrichedSet, revision: (enrichedSet.revision ?? 0) + 1, confirmed: false },
                    ].sort((a, b) => a.set_idx - b.set_idx),
                  }
                : it,
            ),
          }
        : prev,
    );
    void sendOrQueue(
      enrichedSet.id,
      enrichedSet.source === 'watch' ? '/api/watch' : '/api/session',
      'PATCH',
      {
        action: 'set',
        date: session.date,
        day_key: session.day_key,
        set: enrichedSet,
      },
    );
  };

  const handleUndo = (s: SetLog) => {
    const item = session.items.find((i) => i.ex_id === s.ex_id);
    if (!item || !session.editable) return;

    mutate((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items
              .map((it) => {
                if (item.split === 'previous' && it.original_ex_id === item.original_ex_id) {
                  const delta = it.ex_id === s.ex_id ? -1 : it.split === 'current' ? 1 : 0;
                  return {
                    ...it,
                    prediction: { ...it.prediction, sets: it.prediction.sets + delta },
                    done: it.done.filter((x) => x.id !== s.id),
                  };
                }
                return { ...it, done: it.done.filter((x) => x.id !== s.id) };
              })
              .filter((it) => it.prediction.sets > 0),
          }
        : prev,
    );
    void sendOrQueue('undo-' + s.id, '/api/session', 'PATCH', {
      action: 'undo',
      revision: s.revision ?? 0,
      day_key: session.day_key,
      date: session.date,
      id: s.id,
    }).then((result) => {
      if (item.split && result && !result.remaining) void refetch();
    });
  };
  const handleSwap = async (fromId: string, toId: string, permanent: boolean) => {
    const target = session.items.find((it) => it.ex_id === fromId);
    if (!navigator.onLine) {
      setActionError('Necesitas conexión para cambiar de máquina.');
      return;
    }
    if (pendingCount()) {
      setActionError('Espera a que se guarden las series antes de cambiar de máquina.');
      return;
    }
    if (target?.done.length || target?.split || watchOpen) {
      const result = await api('/api/session', {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'switch_equipment',
          date: session.date,
          day_key: session.day_key,
          run_id: session.run_id,
          from: fromId,
          to: toId,
        }),
      });
      if (result.ok) {
        setActionError(null);
        await refetch();
      } else
        setActionError(
          result.error.status
            ? result.error.message
            : 'No se confirmó el cambio. Actualiza el turno al recuperar la conexión.',
        );
      return;
    }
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

  const handleRevertOverride = async (key: string) => {
    const res = await api<{ ok: boolean }>('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'edit',
        edit: { type: 'revert_override', key },
      }),
    });
    if (res.ok) await refetch();
    else setActionError(res.error.message);
  };

  const handleCheckIn = (checkin: CheckIn) => {
    const r = new ReadinessEngine();
    const out = r.compute({ checkin, perf: [] });
    r.dispose();
    mutate((prev) =>
      prev ? { ...prev, items: refreshDaily(prev.items, checkin), status: out.status, checkin } : prev,
    );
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
    if (result && !result.remaining && !result.reviewed) {
      await refetch();
      void celebrate(sex, 'session');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setClosing(false);
  };

  const clearReview = async () => {
    try {
      if (
        reviewed &&
        (await ask({
          title: '¿Descartar este aviso?',
          message: 'Se borrará solo esta copia local. Los demás registros se conservan.',
          accept: 'Descartar aviso',
        }))
      )
        discardNotice(reviewed);
    } catch {
      setActionError('No se pudo limpiar la bandeja. Revisa el almacenamiento del dispositivo.');
    } finally {
      setReviewed(nextNotice());
    }
  };

  const pendingNotice = (
    <>
      {queued > 0 && (
        <p className="rounded-xl border border-[var(--gold-border)] bg-[var(--gold-bg)] px-3 py-2 text-xs text-[var(--gold)]">
          {queued} {queued === 1 ? 'registro guardado' : 'registros guardados'} en este dispositivo.{' '}
          <button
            type="button"
            className="underline cursor-pointer"
            onClick={async () => {
              const res = await flush();
              setQueued(res.remaining);
              setReviewed(nextNotice());
              setActionError(res.reviewed && !res.remaining ? null : (res.error ?? null));
              if (!res.remaining) await refetch();
            }}
          >
            Sincronizar
          </button>
          <button type="button" className="ml-3 underline cursor-pointer" onClick={downloadPending}>
            Exportar pendientes
          </button>
        </p>
      )}
      {reviewed && (
        <div
          role="status"
          className="rounded-xl border border-[var(--gold-border)] bg-[var(--gold-bg)] p-3 text-xs text-[var(--gold)]"
        >
          <p>{reviewed.message}</p>
          {reviewed.count > 1 && <p>Quedan {reviewed.count - 1} avisos más.</p>}
          <button type="button" className="min-h-10 underline" onClick={clearReview}>
            Descartar aviso
          </button>
          <button type="button" className="ml-4 min-h-10 underline" onClick={downloadReviewed}>
            Guardar copia
          </button>
        </div>
      )}
      {actionError && (
        <p className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]">
          {actionError}
        </p>
      )}
    </>
  );

  if (session.plan_finished || session.items.length === 0) {
    return (
      <main className="space-y-4 animate-fade-up">
        {pendingNotice}
        <Card className="space-y-3 py-8 text-center">
          <h1 className="font-display text-xl font-semibold text-[var(--text)]">
            {session.plan_finished ? COPY.session.noPlan : COPY.session.restDay}
          </h1>
          <p className="text-xs text-[var(--muted)]">{COPY.statusHint.rest}</p>
          <Link href="/planes" className="inline-block">
            <Button>{COPY.nav.planes}</Button>
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="space-y-4 animate-fade-up">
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

      {/* Acceso discreto: Entrené sin celular o mover turno */}
      {!closedInfo && (
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
          <span>
            ≈{' '}
            {Math.ceil(
              session.items.reduce(
                (t, it) =>
                  t +
                  Math.max(0, it.prediction.sets - it.done.length) *
                    (SET_SECONDS + restStep(it, session.checkin).seconds),
                0,
              ) / 60,
            )}{' '}
            min restantes · {queued ? 'Pendiente' : 'Al día'}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWatchOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hi)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer transition-colors"
            >
              <Watch size={12} className="text-[var(--accent)]" aria-hidden="true" />
              {hrLive ? `♥ ${hrLive.bpm}` : 'Reloj'}
            </button>
            {doneSets === 0 && (
              <button
                type="button"
                onClick={() => setQuickOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hi)] bg-[var(--card)] px-3 py-1 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer transition-colors"
              >
                <CalendarClock size={12} aria-hidden="true" />
                {COPY.session.quickOption}
              </button>
            )}
          </div>
        </div>
      )}

      {closedInfo && doneSets > 0 && !session.retroactive && (
        <p className="text-xs text-[var(--muted)]" role="status">
          {queued || reviewed
            ? 'Quedan registros pendientes en el móvil'
            : doneSets + ' series guardadas en el servidor'}
        </p>
      )}
      {closedInfo && <SessionSummary session={session} actions={<Share session={session} />} />}

      {session.correctable && (
        <p className="text-xs text-[var(--muted)]">
          Abre un ejercicio y toca una serie para corregirla. Disponible en tu último cierre durante 24 h.
        </p>
      )}

      {/* Calentamiento inicial único de hoy (se oculta al omitir o iniciar la rutina; regresa mañana) */}
      <WarmupCard
        key={session.run_id + ':' + session.day_key}
        run={session.run_id}
        warmup={session.warmup}
        onChange={(change) => {
          mutate((prev) => (prev ? { ...prev, warmup: { ...prev.warmup, ...change } } : prev));
          void sendOrQueue('warmup-' + session.day_key, '/api/session', 'PATCH', {
            action: 'warmup',
            day_key: session.day_key,
            date: session.date,
            change,
          });
        }}
        date={session.date}
        dayKey={session.day_key}
        doneSets={doneSets}
        disabled={closedInfo}
      />

      {session.editable && doneSets === 0 && (
        <DailyCheckIn
          key={session.date + session.day_key + JSON.stringify(session.checkin)}
          initial={session.checkin}
          onSave={handleCheckIn}
        />
      )}

      {(!closedInfo || (session.optional_pm && session.day_key !== session.optional_pm)) && (
        <RecoveryLight session={session} />
      )}

      {/* Tarjetero estilo notificaciones de Apple iPhone */}
      <ExerciseDeck
        key={[session.date, session.run_id, session.day_key].join(':')}
        items={session.items}
        renderCard={(item) => (
          <ExerciseCard
            restSeconds={restStep(item, session.checkin).seconds}
            key={[session.run_id, session.date, session.day_key, item.ex_id, item.adapted?.reason ?? ''].join(
              ':',
            )}
            item={item}
            correctable={session.correctable}
            disabled={!session.editable || Boolean(closedInfo) || closing}
            onSet={(s) => handleSet(item.ex_id, s)}
            onRevertOverride={(k) => void handleRevertOverride(k)}
            onStep={async (step) => {
              const res = await api('/api/plans', {
                method: 'PATCH',
                body: JSON.stringify({ action: 'edit', edit: { type: 'step', ex_id: item.ex_id, step } }),
              });
              if (res.ok) await refetch();
              else setActionError(res.error.message);
            }}
            onUndo={handleUndo}
            onSwap={handleSwap}
          />
        )}
        footer={
          !closedInfo ? (
            <Button
              full
              size="lg"
              disabled={doneSets === 0 || closing || (!session.editable && !session.closing_pending)}
              onClick={() => void handleClose()}
            >
              {closing ? 'Guardando...' : session.closing_pending ? 'Reintentar cierre' : COPY.session.finish}
            </Button>
          ) : undefined
        }
      />

      <QuickSessionSheet
        open={quickOpen}
        session={session}
        onClose={() => setQuickOpen(false)}
        onDone={() => {
          void refetch();
          void celebrate(sex, 'session');
        }}
      />

      {watchSnapshot && watchOpen && (
        <WatchSyncSheet
          open={watchOpen}
          snapshot={watchSnapshot}
          bpm={hrLive?.bpm ?? null}
          account={id}
          key={watchSnapshot.session_id}
          prefs={session.watch ?? { platform: 'apple', auto_sync: false }}
          onPrefs={(prefs) => {
            pause(!prefs.auto_sync);
            mutate((old) => (old ? { ...old, watch: prefs } : old));
          }}
          transportLabel={
            reviewed
              ? 'Por revisar'
              : queued
                ? navigator.onLine
                  ? 'Guardando…'
                  : 'Pendiente'
                : automatic
                  ? transportLabel
                  : 'Manual'
          }
          onPushNow={async () => {
            if (pendingCount() || reviewed) throw Error('Resuelve primero los registros pendientes.');
            return (await bridgeRef.current?.publishSnapshot(watchSnapshot, true)) ?? 'local';
          }}
          onConnectBle={async () => {
            if (!bridgeRef.current) throw new Error('Inicia tu turno primero.');
            return bridgeRef.current.connectHeartRateBle();
          }}
          onWarmupState={(state) => {
            mutate((prev) => (prev ? { ...prev, warmup: { ...prev.warmup, state } } : prev));
            void sendOrQueue('warmup-' + session.day_key, '/api/session', 'PATCH', {
              action: 'warmup',
              day_key: session.day_key,
              date: session.date,
              change: { state },
            });
          }}
          onLogSet={handleSet}
          onUndoSet={handleUndo}
          onSwap={(origId, toId) => void handleSwap(origId, toId, false)}
          onImported={() => {
            void refetch();
          }}
          onClose={() => setWatchOpen(false)}
        />
      )}
    </main>
  );
}
