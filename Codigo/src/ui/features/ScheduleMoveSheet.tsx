'use client';
import { AlertTriangle, ArrowLeftRight, Calendar, CheckCircle2, Layers, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ModeOption, ScheduleAdvisorOutput, TargetDayAdvice } from '@/engines/ScheduleAdvisorEngine';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import type { TurnMoveMode } from '@/types/contracts';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { clearAccountCache } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Skeleton } from '@/ui/primitives/Skeleton';

export interface ScheduleMoveSheetProps {
  open: boolean;
  fromDate: string;
  fromKey: string;
  fromLabel: string;
  onClose: () => void;
  onMoved: () => void;
}

function formatDay(dateIso: string): string {
  return new Date(`${dateIso}T12:00:00Z`).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function ScheduleMoveSheet({
  open,
  fromDate,
  fromKey,
  fromLabel,
  onClose,
  onMoved,
}: ScheduleMoveSheetProps) {
  const [advice, setAdvice] = useState<ScheduleAdvisorOutput | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedDay, setSelectedDay] = useState<TargetDayAdvice | null>(null);
  const [selectedMode, setSelectedMode] = useState<ModeOption | null>(null);
  const [slot, setSlot] = useState<'am' | 'pm'>('pm');
  const [targetTurnKey, setTargetTurnKey] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !fromDate || !fromKey) return;
    let active = true;
    const t = window.setTimeout(() => {
      setLoading(true);
      setAdvice(null);
      setSelectedDay(null);
      setSelectedMode(null);
      setError('');
    }, 0);
    void api<ScheduleAdvisorOutput>(
      `/api/plans?advise=1&from_date=${encodeURIComponent(fromDate)}&from_key=${encodeURIComponent(fromKey)}`,
    ).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) setAdvice(res.data);
      else setError(res.error.message);
    });
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [open, fromDate, fromKey]);

  const chooseDay = (day: TargetDayAdvice) => {
    setSelectedDay(day);
    setTargetTurnKey(day.target_turns[0]?.key);
    const firstMode = day.modes[0] ?? null;
    setSelectedMode(firstMode);
    setSlot(firstMode?.slot_suggestion?.slot ?? 'pm');
    setError('');
  };

  const applyMove = async () => {
    if (!selectedDay || !selectedMode) return;
    if (pendingCount()) {
      setError('Sincroniza primero tus series pendientes antes de mover la agenda.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const mode: TurnMoveMode = selectedMode.mode;
      const res = await api<{ ok: true }>('/api/plans', {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'edit',
          edit: {
            type: 'move_turn',
            from_date: fromDate,
            from_key: fromKey,
            to_date: selectedDay.date,
            ...(targetTurnKey && (mode === 'swap' || mode === 'merge') ? { to_key: targetTurnKey } : {}),
            mode,
            ...(mode === 'double' ? { slot } : {}),
          },
        }),
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      clearAccountCache();
      onMoved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const riskBadge = (risk: ModeOption['risk']) => {
    if (risk === 'high') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--danger)]">
          <AlertTriangle size={11} /> Riesgoso
        </span>
      );
    }
    if (risk === 'medium') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--gold-border)] bg-[var(--gold-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)]">
          Con precaución
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
        <CheckCircle2 size={11} /> Óptimo
      </span>
    );
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={`Mover ${fromLabel}`}>
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          El asesor revisa choque muscular, días vecinos y tu fatiga real para sugerirte la opción más segura.
        </p>

        {loading && (
          <div className="space-y-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {!loading && advice && !selectedDay && (
          <div className="space-y-2">
            {advice.candidates.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                No hay otros días disponibles para mover este turno en la semana actual.
              </p>
            ) : (
              advice.candidates.map((cand) => (
                <button
                  key={cand.date}
                  type="button"
                  onClick={() => chooseDay(cand)}
                  className="flex w-full items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-all hover:border-[var(--accent-border)] cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Calendar size={13} className="text-[var(--accent)]" />
                      <span className="text-sm font-semibold capitalize text-[var(--text)]">
                        {cand.is_same_day ? 'Hoy (cambiar jornada)' : formatDay(cand.date)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          cand.badge === 'Mejor opción'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : cand.badge === 'Con precaución'
                              ? 'bg-[var(--gold-bg)] text-[var(--gold)]'
                              : 'bg-[var(--secondary-soft)] text-[var(--secondary)]'
                        }`}
                      >
                        {cand.badge}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted)]">{cand.summary}</p>
                    {cand.target_turns.length > 0 && (
                      <p className="text-[11px] text-[var(--faint)]">
                        Ocupado con: {cand.target_turns.map((t) => t.label).join(' · ')}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs font-medium text-[var(--accent)]">Elegir →</span>
                </button>
              ))
            )}
          </div>
        )}

        {selectedDay && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold capitalize text-[var(--text)]">
                Destino: {selectedDay.is_same_day ? 'Hoy (intercambio AM ↔ PM)' : formatDay(selectedDay.date)}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(null);
                  setSelectedMode(null);
                }}
                className="text-xs text-[var(--accent)] cursor-pointer"
              >
                ← Cambiar día
              </button>
            </div>

            {/* Si el día destino tiene más de un turno, elegir con cuál intercambiar o unir */}
            {selectedDay.target_turns.length > 1 &&
              selectedMode &&
              (selectedMode.mode === 'swap' || selectedMode.mode === 'merge') && (
                <div className="space-y-1.5">
                  <p className="text-[11px] text-[var(--muted)]">¿Con cuál turno de ese día?</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedDay.target_turns.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTargetTurnKey(t.key)}
                        className={`rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer ${
                          targetTurnKey === t.key
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {/* Modos ordenados por prioridad: 1. Intercambiar -> 2. Doble jornada -> 3. Unir */}
            <div className="space-y-2">
              {selectedDay.modes.map((opt) => {
                const active = selectedMode?.mode === opt.mode;
                const Icon =
                  opt.mode === 'swap'
                    ? ArrowLeftRight
                    : opt.mode === 'merge'
                      ? Layers
                      : Sparkles;
                return (
                  <div
                    key={opt.mode}
                    onClick={() => {
                      setSelectedMode(opt);
                      if (opt.slot_suggestion) setSlot(opt.slot_suggestion.slot);
                    }}
                    className={`rounded-2xl border p-3.5 transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hi)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon size={15} className="text-[var(--accent)]" />
                        <span className="text-sm font-semibold text-[var(--text)]">{opt.label}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {opt.recommended && (
                          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                            Recomendado
                          </span>
                        )}
                        {riskBadge(opt.risk)}
                      </div>
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-soft)]">{opt.headline}</p>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-[11px] tabular-nums text-[var(--muted)]">
                        ~{opt.estimated_minutes} min · {opt.overlap_pct} % cruce muscular
                      </span>
                      <SmartDisclosure
                        title={`Detalle · ${opt.label}`}
                        trigger={
                          <span className="text-[11px] font-medium text-[var(--accent)] underline underline-offset-2">
                            Ver análisis
                          </span>
                        }
                        simple={() => <p>{opt.headline}</p>}
                        tech={() => <p>{opt.tech}</p>}
                      />
                    </div>

                    {/* Sugerencia opcional de AM/PM (el usuario siempre decide) */}
                    {active && opt.mode === 'double' && (
                      <div
                        className="mt-3 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                          {opt.slot_suggestion?.note}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {(['am', 'pm'] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setSlot(s)}
                              className={`min-h-[38px] rounded-xl border text-xs font-medium cursor-pointer ${
                                slot === s
                                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                              }`}
                            >
                              {s === 'am' ? 'Poner en Mañana (AM)' : 'Poner en Tarde (PM)'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {selectedMode?.mode === 'merge' && selectedMode.risk === 'high' && advice?.best_date && (
              <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs text-[var(--danger)]">
                Unir aquí es riesgoso por fatiga acumulada. Alternativa más limpia esta semana:{' '}
                <strong className="capitalize">{formatDay(advice.best_date)}</strong>.
              </div>
            )}

            <Button full size="lg" loading={saving} disabled={!selectedMode} onClick={() => void applyMove()}>
              Confirmar cambio
            </Button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
