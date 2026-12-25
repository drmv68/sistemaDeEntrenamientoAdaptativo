'use client';
import { unitNames } from '@/engines/home';
import { ArrowLeftRight, CheckCircle2, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import type { SessionDTO } from '@/types/contracts';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import dynamic from 'next/dynamic';
const ScheduleMoveSheet = dynamic(() => import('@/ui/features/ScheduleMoveSheet').then(m => m.ScheduleMoveSheet));
import type { Turn } from '@/ui/features/Week';
import { clearAccountCache } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { NumberStepper } from '@/ui/primitives/NumberStepper';

type AgendaDay = { date: string; turns: Turn[] };

export interface QuickSessionSheetProps {
  open: boolean;
  session: SessionDTO;
  onClose: () => void;
  onDone: () => void;
  onMoved: () => void;
}

export function QuickSessionSheet({ open, session, onClose, onDone, onMoved }: QuickSessionSheetProps) {
  const [step, setStep] = useState<'menu' | 'retro'>('menu');
  const [moveOpen, setMoveOpen] = useState(false);
  const [pastOptions, setPastOptions] = useState<{ date: string; key: string; label: string }[]>([]);
  const [targetDate, setTargetDate] = useState(session.date);
  const [targetKey, setTargetKey] = useState(session.day_key);
  const [adjustMode, setAdjustMode] = useState(false);
  const [edits, setEdits] = useState<Record<string, { kg: number; reps: number }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = window.setTimeout(() => {
      setStep('menu');
      setTargetDate(session.date);
      setTargetKey(session.day_key);
      setAdjustMode(false);
      setEdits({});
      setError('');
    }, 0);
    void api<AgendaDay[]>('/api/plans?agenda').then((res) => {
      if (!active || !res.ok) return;
      const list: { date: string; key: string; label: string }[] = [];
      for (const d of res.data) {
        for (const tr of d.turns) {
          if (tr.retroactive_eligible) {
            list.push({
              date: d.date,
              key: tr.key,
              label: `${d.date === session.date ? 'Hoy' : d.date} · ${tr.label}`,
            });
          }
        }
      }
      setPastOptions(list);
    });
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [open, session.date, session.day_key]);

  const isTodayTarget = targetDate === session.date && targetKey === session.day_key;

  const submitRetroactive = async () => {
    if (pendingCount()) {
      setError('Sincroniza tus series pendientes primero.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const adjustments =
        adjustMode && isTodayTarget
          ? Object.entries(edits).map(([ex_id, v]) => ({ ex_id, kg: v.kg, reps: v.reps }))
          : undefined;
      const res = await api<{ ok: true }>('/api/session', {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'retroactive',
          date: targetDate,
          day_key: targetKey,
          ...(adjustments?.length ? { adjustments } : {}),
        }),
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      clearAccountCache();
      onDone();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <BottomSheet
        open={open && !moveOpen}
        onClose={onClose}
        title={step === 'menu' ? '¿Sin registro en vivo hoy?' : 'Marcar entrenamiento completado'}
      >
        {step === 'menu' ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Elige qué pasó con este turno sin desordenar tus gráficas ni tus promedios de descanso.
            </p>

            <button
              type="button"
              onClick={() => setStep('retro')}
              className="flex w-full items-start gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4 text-left transition-transform active:scale-[0.99] cursor-pointer"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--card)] text-[var(--accent)]">
                <CheckCircle2 size={18} />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--text)]">Ya entrené (sin celular)</p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Guarda la sesión o corrige lo que hiciste. Cuenta para tu racha.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setMoveOpen(true);
              }}
              className="flex w-full items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-transform hover:border-[var(--border-hi)] active:scale-[0.99] cursor-pointer"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--card)] text-[var(--secondary)]">
                <ArrowLeftRight size={18} />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--text)]">
                  Hoy no puedo entrenar (mover turno)
                </p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Pasa esta rutina a un día libre, intercámbiala con otro día o arma doble jornada con ayuda
                  del asesor.
                </p>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                <Smartphone size={13} /> Registrar un turno pasado
              </span>
              <button
                type="button"
                onClick={() => setStep('menu')}
                className="text-[var(--accent)] cursor-pointer"
              >
                ← Volver
              </button>
            </div>

            {pastOptions.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[var(--text)]">¿Qué turno completaste?</p>
                <div className="space-y-1.5">
                  {pastOptions.map((opt) => {
                    const sel = opt.date === targetDate && opt.key === targetKey;
                    return (
                      <button
                        key={`${opt.date}:${opt.key}`}
                        type="button"
                        onClick={() => {
                          setTargetDate(opt.date);
                          setTargetKey(opt.key);
                          setAdjustMode(false);
                        }}
                        className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                          sel
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isTodayTarget && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustMode(false)}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium cursor-pointer ${
                    !adjustMode
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  Hice lo programado
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustMode(true)}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-medium cursor-pointer ${
                    adjustMode
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  Ajustar lo que hice
                </button>
              </div>
            )}

            {adjustMode && isTodayTarget && (
              <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                {session.items.map((it) => {
                  const cur = edits[it.ex_id] ?? { kg: it.prediction.kg, reps: it.prediction.reps };
                  return (
                    <div
                      key={it.ex_id}
                      className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
                    >
                      <p className="text-xs font-semibold text-[var(--text)]">{it.name}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {!it.home && <NumberStepper
                          label="Peso"
                          value={cur.kg}
                          step={it.step_kg}
                          unit="kg"
                          onChange={(kg) => setEdits((prev) => ({ ...prev, [it.ex_id]: { ...cur, kg } }))}
                        />}
                        <NumberStepper
                          label={it.home ? unitNames[it.home.unit] + (it.home.perSide ? ' por lado' : '') : 'Reps'}
                          value={cur.reps}
                          step={1}
                          min={1}
                          max={100}
                          onChange={(reps) => setEdits((prev) => ({ ...prev, [it.ex_id]: { ...cur, reps } }))}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs text-[var(--danger)]">
                {error}
              </p>
            )}

            <Button full size="lg" loading={busy} onClick={() => void submitRetroactive()}>
              Confirmar sesión completada
            </Button>
          </div>
        )}
      </BottomSheet>

      {moveOpen && <ScheduleMoveSheet
        open={moveOpen}
        fromDate={session.date}
        fromKey={session.day_key}
        fromLabel={session.day_label}
        onClose={onClose}
        onMoved={onMoved}
      />}
    </>
  );
}
