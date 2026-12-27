'use client';
import { FamilyMessage } from '@/ui/features/FamilyMessage';
import { writePref } from '@/lib/clientPrefs';

import { CalendarClock, Watch } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { COPY } from '@/config/copy';
import { refreshDaily } from '@/engines/daily';
import { restStep, movementSeconds } from '@/engines/pacing';
import { ReadinessEngine } from '@/engines';
import { api } from '@/lib/apiClient';
import { celebrate } from '@/lib/confetti';
import {
  discardNotice,
  downloadPending,
  downloadReviewed,
  enqueue,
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
import dynamic from 'next/dynamic';
const RestCoachCard = dynamic(() => import('@/ui/features/RestCoachCard').then(m => m.RestCoachCard));
const QuickSessionSheet = dynamic(() => import('@/ui/features/QuickSessionSheet').then(m => m.QuickSessionSheet));
import { RecoveryLight } from '@/ui/features/RecoveryLight';
import { SessionHeader } from '@/ui/features/SessionHeader';
import { SessionSummary } from '@/ui/features/SessionSummary';
import { WarmupCard } from '@/ui/features/WarmupCard';

import { Share } from '@/ui/features/WorkoutTools';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { ClosedReview, FinishReview, PreviousClose } from '@/ui/features/SessionReview';
import { completion } from '@/lib/sessionCompletion';
import { invalidateCachePaths, useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { useConfirm } from '@/ui/primitives/ConfirmSheet';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';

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
  const turn = session?.day_key ? JSON.stringify([date,session.run_id,session.day_key]) : '';
  useEffect(() => {
    if (!session) return;
    timer.bind(session.closed ? "" : turn);
  }, [turn, session, timer]);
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

  const [reviewTurn, setReviewTurn] = useState('');
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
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

    window.addEventListener('storage', refreshReview);
    window.addEventListener(UI_EVENTS.goalUpdated, onGoalUpdated);
    window.addEventListener(UI_EVENTS.profileUpdated, onGoalUpdated);
    if (location.hash === '#reloj') location.replace('/reloj');
    const stop = initOfflineSync((res) => {
      setQueued(res.remaining);
      setReviewed(nextNotice());
      setActionError(res.reviewed && !res.remaining ? null : (res.error ?? null));
      if (!res.remaining) {
        if (res.sent) invalidateCachePaths(['/api/session','/api/progress']);
        void refetch();
      }
    });
    return () => {
      window.removeEventListener('storage', refreshReview);
      window.removeEventListener(UI_EVENTS.goalUpdated, onGoalUpdated);
      window.removeEventListener(UI_EVENTS.profileUpdated, onGoalUpdated);

      stop();
    };
  }, [refetch]);

  const sendOrQueue = async (mutationId: string, url: string, method: 'PATCH' | 'POST', body: object, refresh = true) => {
    try {
      setQueued(
        enqueue({ id: mutationId, url, method, body: { run_id: session?.run_id, ...body } }),
      );
    } catch {
      setActionError('No se guardó el registro. Revisa el almacenamiento y vuelve a intentar.');
      await refetch();
      return;
    }
    const result = await flush();
    setQueued(result.remaining);
    setReviewed(nextNotice());
    if (!result.remaining && (refresh || result.reviewed)) {
      if (result.sent && 'action' in body && (body.action === 'close' || session?.closed || body.action === 'add_missing'))
        invalidateCachePaths(['/api/progress','/api/session']);
      await refetch();
    }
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
          <Button onClick={() => dayParam ? setDayParam(null) : void refetch()}>{dayParam ? 'Volver a Hoy' : 'Reintentar'}</Button>
        </Card>
      </main>
    );
  }

  const closedInfo = Boolean(session.closed);
  const { done: doneSets, total: totalSets, missing } = completion(session);

  const handleSet = (exId: string, set: SetLog, closingNext = false) => {
    setActionError(null);
    const enrichedSet = set;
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
    return sendOrQueue(
      enrichedSet.id,
      enrichedSet.source === 'watch' ? '/api/watch' : '/api/session',
      'PATCH',
      {
        action: 'set',
        date: session.date,
        day_key: session.day_key,
        set: enrichedSet,
      },
      !closingNext,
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
    });
  };
  const handleSwap = async (fromId: string, toId: string, permanent: boolean) => {
    const target = session.items.find((it) => it.ex_id === fromId);
    if (!navigator.onLine) {
      setActionError('Necesitas conexión para cambiar de ejercicio.');
      return;
    }
    if (pendingCount()) {
      setActionError('Espera a que se guarden las series antes de cambiar de ejercicio.');
      return;
    }
    if (target?.done.length || target?.split || (target?.turnSwap && target.plan.technique === "normal") ||
        target?.substitutes.some(s => s.id === toId && s.inferred)) {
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

  const saveClosed = async (record: SessionDTO, set: SetLog) => {
    setSaving(true);
    try {
      const result = await sendOrQueue(set.id, '/api/session', 'PATCH', {
        action: set.revision === undefined ? 'add_missing' : 'set',
        run_id: record.run_id,
        sync_rev: record.sync_rev,
        date: record.date,
        day_key: record.day_key,
        set,
      });
      return Boolean(result?.sent && !result.reviewed && !result.remaining);
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async (confirmedMissing = 0) => {
    setReviewTurn('');
    setClosing(true);
    setActionError(null);
    const result = await sendOrQueue('close', '/api/session', 'PATCH', {
      action: 'close',
      confirmedMissing,
      date: session.date,
      day_key: session.day_key,
    });
    if (result && !result.reviewed) timer.skip();
    if (result?.sent && !result.remaining && !result.reviewed) {
      if (!confirmedMissing) void celebrate(sex, 'session');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setClosing(false);
  };

  const confirmMissing = async (set: SetLog) => {
    setSaving(true);
    try {
      const last = missing === 1;
      const result = await handleSet(set.ex_id, { ...set, late_entry: true }, last);
      if (!result || result.reviewed || result.login || (result.error && !result.remaining)) {
        setReviewTurn('');
        return;
      }
      if (last) await handleClose();
      else if (result.remaining) setReviewTurn('');
    } finally {
      setSaving(false);
    }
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
            Reintentar envío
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

  const family = <>
    {session.familyMessage && <FamilyMessage message={session.familyMessage}/>}
    {session.previousClose && <PreviousClose key={session.previousClose.date + session.previousClose.key} previous={session.previousClose} busy={saving || !!queued} onSave={saveClosed}/>}
  </>;
  if (session.coach)
    return <main className="space-y-4 animate-fade-up">{pendingNotice}{family}<RestCoachCard coach={session.coach}/></main>;

  if (session.plan_finished || session.items.length === 0) {
    return (
      <main className="space-y-4 animate-fade-up">
        {pendingNotice}
        {family}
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
      {family}
      {session.suggest_restart && !doneSets && !closedInfo && (
        <p className="text-sm text-[var(--muted)]">Tras la pausa, retomamos con calma. También puedes{' '}
          <Link className="underline" href="/planes">reiniciar o elegir otra rutina</Link>.
        </p>
      )}
      <SessionHeader
        session={extras?.date === session.date ? { ...session, extras } : session}
        doneSets={doneSets}
        totalSets={totalSets}
        onSelectDay={(dk) => {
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
                    (movementSeconds(it) + restStep(it, session.checkin ?? session.morning_checkin).seconds),
                0,
              ) / 60,
            )}{' '}
            min restantes · {queued ? 'Pendiente' : 'Al día'}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/reloj"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hi)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer transition-colors"
            >
              <Watch size={12} className="text-[var(--accent)]" aria-hidden="true" />
              Reloj
            </Link>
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

      {/* Calentamiento inicial único de hoy (se oculta al omitir o iniciar la rutina; regresa mañana) */}
      <WarmupCard
        exercises={session.items}
        key={session.run_id + ':' + session.day_key}
        run={session.run_id}
        home={session.items.every(i=>i.home)}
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
      {closedInfo ? (
        <ClosedReview key={turn} session={session} busy={saving || !!queued} onSave={saveClosed} />
      ) : <ExerciseDeck
        key={[session.date, session.run_id, session.day_key].join(':')}
        items={session.items}
        renderCard={(item) => (
          <ExerciseCard
            restSeconds={restStep(item, session.checkin ?? session.morning_checkin).seconds}
            key={[session.run_id, session.date, session.day_key, item.ex_id, item.adapted?.reason ?? ''].join(
              ':',
            )}
            item={item}
            correctable={session.correctable}
            disabled={!session.editable || saving || closing}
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
            <Button
              full
              size="lg"
              disabled={doneSets === 0 || saving || closing || (!session.editable && !session.closing_pending)}
              onClick={() => missing && !session.closing_pending ? setReviewTurn(turn) : void handleClose()}
            >
              {closing ? 'Guardando...' : session.closing_pending ? 'Reintentar cierre' : COPY.session.finish}
            </Button>
        }
      />}
      {reviewTurn && reviewTurn === turn && !closedInfo && missing > 0 && (
        <FinishReview session={session} busy={saving || closing}
          onCancel={() => setReviewTurn('')} onFinish={handleClose} onSet={confirmMissing} />
      )}

      {quickOpen && <QuickSessionSheet
        onMoved={() => dayParam ? setDayParam(null) : void refetch()}
        open={quickOpen}
        session={session}
        onClose={() => setQuickOpen(false)}
        onDone={() => {
          void refetch();
          void celebrate(sex, 'session');
        }}
      />}
    </main>
  );
}
