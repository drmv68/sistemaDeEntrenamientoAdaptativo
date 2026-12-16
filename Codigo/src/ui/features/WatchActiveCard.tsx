'use client';
import {
  Activity,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Flame,
  HeartPulse,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useState } from 'react';
import { SET_DEFAULTS } from '@/config/constants';
import { MUSCLE_LABEL } from '@/config/muscles';
import { unitFor } from '@/engines/units';
import type { Pain, SetLog, Tech, WatchSessionSnapshot } from '@/types/contracts';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { Button } from '@/ui/primitives/Button';
import { NumberStepper } from '@/ui/primitives/NumberStepper';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';

export interface WatchActiveCardProps {
  snapshot: WatchSessionSnapshot;
  transportLabel: string;
  bpm: number | null;

  bleAvailable: boolean;
  onConnectBle?: () => void;
  onWarmupState: (state: 'done' | 'skipped') => void;
  onLogSet: (exId: string, set: SetLog) => void;
  onUndoSet: (set: SetLog) => void;
  onSwap: (origExId: string, toExId: string) => void;
}

export function WatchActiveCard({
  snapshot,
  transportLabel,
  bpm,

  bleAvailable,
  onConnectBle,
  onWarmupState,
  onLogSet,
  onUndoSet,
  onSwap,
}: WatchActiveCardProps) {
  const { vibrate } = useHaptics();
  const timer = useRestTimer();

  const exercises = snapshot.exercises;
  const firstPendingIdx = Math.max(
    0,
    exercises.findIndex((ex) => ex.done.length < ex.target_sets),
  );
  const [cursor, setCursor] = useState(firstPendingIdx);
  const idx = exercises.length ? Math.min(cursor, exercises.length - 1) : 0;
  const card = exercises[idx];

  const [manualKg, setManualKg] = useState<number | null>(null);
  const [manualReps, setManualReps] = useState<number | null>(null);
  const [pain, setPain] = useState<Pain>(SET_DEFAULTS.pain);
  const [tech, setTech] = useState<Tech>(SET_DEFAULTS.tech);
  const [showRamps, setShowRamps] = useState(false);
  const [showSwap, setShowSwap] = useState(false);
  const [showFeel, setShowFeel] = useState(false);

  if (!card) {
    return (
      <div className="rounded-3xl border border-[var(--border-hi)] bg-[var(--card)] p-5 text-center text-xs text-[var(--muted)]">
        No hay ejercicios activos para mostrar en el reloj hoy.
      </div>
    );
  }

  const unit = unitFor(card.ex_id);
  const lastDone = card.done.at(-1);
  const kg = manualKg ?? lastDone?.kg ?? card.target_kg;
  const reps = manualReps ?? card.target_reps;
  const doneCount = card.done.length;
  const completed = doneCount >= card.target_sets;
  const progressRatio = Math.min(1, doneCount / Math.max(1, card.target_sets));

  const switchExercise = (nextIdx: number) => {
    setCursor(nextIdx);
    setManualKg(null);
    setManualReps(null);
    setShowSwap(false);
    setShowRamps(false);
    setShowFeel(false);
    setPain(SET_DEFAULTS.pain);
    setTech(SET_DEFAULTS.tech);
  };

  const handleCompleteSet = () => {
    if (!snapshot.editable || snapshot.closed || completed) return;
    vibrate('done');
    const setLog: SetLog = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${card.ex_id}-${Date.now()}`,
      ex_id: card.ex_id,
      set_idx: doneCount + 1,
      kg,
      reps,
      rir: card.target_rir,
      effort_reported: false,
      pain,
      tech,

      source: 'web',
      done_at: new Date().toISOString(),
    };
    onLogSet(card.ex_id, setLog);
    if (doneCount + 1 < card.target_sets) timer.start(card.rest_s);
    else timer.skip();
    setPain(SET_DEFAULTS.pain);
    setTech(SET_DEFAULTS.tech);
    setShowFeel(false);
  };

  return (
    <div className="space-y-3 rounded-3xl border border-[var(--border-hi)] bg-[var(--card)] p-4 shadow-[var(--shadow-float)]">
      {/* Banda superior tipo esfera OLED de reloj: Estado de enlace + Pulso BLE + Navegación */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)] animate-pulse" />
          <span className="truncate text-[11px] font-semibold text-[var(--text)]">
            {transportLabel} · rev {snapshot.rev}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {bpm ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--danger)]">
              <HeartPulse size={12} /> {bpm} bpm
            </span>
          ) : bleAvailable && onConnectBle ? (
            <button
              type="button"
              onClick={onConnectBle}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hi)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
            >
              <HeartPulse size={11} /> Conectar pulso
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--muted)]">
              <Activity size={11} /> En vivo
            </span>
          )}
        </div>
      </div>

      {/* Calentamiento rápido sincronizado si aún sigue pendiente */}
      {snapshot.editable && !snapshot.closed && snapshot.warmup.state === undefined && doneCount === 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--gold-border)] bg-[var(--gold-bg)] px-3 py-2 text-xs text-[var(--gold)]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Flame size={13} /> Calentamiento pendiente
          </span>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => onWarmupState('done')}
              className="rounded-lg bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] cursor-pointer"
            >
              ✓ Listo
            </button>
            <button
              type="button"
              onClick={() => onWarmupState('skipped')}
              className="rounded-lg px-2 py-1 text-[11px] font-medium opacity-85 hover:opacity-100 cursor-pointer"
            >
              Omitir
            </button>
          </div>
        </div>
      )}

      {/* Cabecera de ejercicio con selector ‹ anterior / siguiente › */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Ejercicio anterior"
          disabled={idx === 0}
          onClick={() => switchExercise(Math.max(0, idx - 1))}
          className="grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-30 cursor-pointer"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="flex items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            <span>
              {idx + 1}/{exercises.length} · {MUSCLE_LABEL[card.muscle]}
            </span>
            {snapshot.daily_mode === 'protect' && (
              <span className="rounded-full bg-[var(--gold-bg)] px-1.5 py-0.5 text-[9px] text-[var(--gold)]">
                Cuidado
              </span>
            )}
            {snapshot.daily_mode === 'push' && (
              <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] text-[var(--accent)]">
                On Fire
              </span>
            )}
          </div>
          <h3 className="mt-0.5 truncate font-display text-base font-semibold text-[var(--text)]">
            {card.name}
          </h3>
        </div>

        <button
          type="button"
          aria-label="Siguiente ejercicio"
          disabled={idx >= exercises.length - 1}
          onClick={() => switchExercise(Math.min(exercises.length - 1, idx + 1))}
          className="grid size-9 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] disabled:opacity-30 cursor-pointer"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Barra de progreso de series + referencia previa + descanso */}
      <div className="space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-inset)] p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--accent)]">
            {completed ? 'Ejercicio completado ✓' : `Serie ${doneCount + 1} de ${card.target_sets}`}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-[var(--muted)]">
            <Timer size={12} /> Descanso {card.rest_s} s
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-hi)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${progressRatio * 100}%` }}
          />
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--text-soft)]">
          <Sparkles size={11} className="mr-1 inline text-[var(--gold)]" />
          {card.reason_simple}
        </p>

        {card.prev_label && <p className="text-[11px] text-[var(--muted)]">{card.prev_label}</p>}

        {(card.tempo_hint || card.technique_hint) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {card.tempo_hint && (
              <span className="rounded-lg bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--text-soft)]">
                ⏱ {card.tempo_hint}
              </span>
            )}
            {card.technique_hint && (
              <span className="rounded-lg bg-[var(--secondary-soft)] px-2 py-0.5 text-[10px] text-[var(--secondary)]">
                {card.technique_hint}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Controles rápidos tipo Digital Crown / Hevy */}
      {!completed && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 max-[420px]:[&>div]:w-full max-[420px]:[&>div]:flex-row max-[420px]:[&>div]:justify-between">
            {unit !== 'min' && (
              <NumberStepper label="Peso" value={kg} step={card.step_kg} unit="kg" onChange={setManualKg} />
            )}
            <NumberStepper
              label={unit === 'reps' ? 'Reps' : unit === 'min' ? 'Minutos' : 'Metros'}
              value={reps}
              step={1}
              min={1}
              max={100}
              onChange={setManualReps}
            />
          </div>

          {/* Atajos de 1 toque sin teclado */}
          {unit !== 'min' && card.step_kg > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setManualKg(Math.max(0, +(kg - card.step_kg).toFixed(2)))}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                −{card.step_kg} kg
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualKg(card.target_kg);
                  setManualReps(card.target_reps);
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text-soft)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                Meta ({card.target_kg}×{card.target_reps})
              </button>
              <button
                type="button"
                onClick={() => setManualKg(+(kg + card.step_kg).toFixed(2))}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--accent)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                +{card.step_kg} kg
              </button>
            </div>
          )}

          <Button full size="lg" disabled={!snapshot.editable || snapshot.closed} onClick={handleCompleteSet}>
            ✓ Serie {doneCount + 1} completada
          </Button>
        </div>
      )}

      {/* Barra de interacción rápida en muñeca: Aproximación · Cambiar máquina · Sensación · Deshacer */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-2 text-[11px]">
        <div className="flex flex-wrap gap-1.5">
          {card.ramps.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowRamps((v) => !v);
                setShowSwap(false);
                setShowFeel(false);
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-medium cursor-pointer ${
                showRamps
                  ? 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              <Flame size={12} /> 40/60/80 %
            </button>
          )}
          {snapshot.editable && !snapshot.closed && card.substitutes.length > 0 && !completed && (
            <button
              type="button"
              onClick={() => {
                setShowSwap((v) => !v);
                setShowRamps(false);
                setShowFeel(false);
              }}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-medium cursor-pointer ${
                showSwap
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
              }`}
            >
              <ArrowLeftRight size={12} /> Sustituto
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowFeel((v) => !v);
              setShowRamps(false);
              setShowSwap(false);
            }}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 font-medium cursor-pointer ${
              showFeel
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
            }`}
          >
            <SlidersHorizontal size={12} /> Técnica/Dolor
          </button>
        </div>

        {lastDone && snapshot.editable && !snapshot.closed && (
          <button
            type="button"
            onClick={() => onUndoSet(lastDone)}
            className="inline-flex items-center gap-1 px-2 py-1.5 font-medium text-[var(--gold)] hover:underline cursor-pointer"
          >
            <RotateCcw size={12} /> Deshacer última
          </button>
        )}
      </div>

      {/* Sub-paneles desplegables ligeros */}
      {showRamps && card.ramps.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-center">
          {card.ramps.map((r) => (
            <div key={r.percent} className="rounded-xl bg-[var(--card)] p-2">
              <p className="text-[10px] font-semibold text-[var(--accent)]">{r.percent} %</p>
              <p className="text-xs font-bold tabular-nums text-[var(--text)]">{r.load} kg</p>
            </div>
          ))}
        </div>
      )}

      {snapshot.editable && showSwap && card.substitutes.length > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
          <p className="text-[11px] font-medium text-[var(--muted)]">Cambiar máquina ahora:</p>
          <div className="flex flex-wrap gap-1.5">
            {card.substitutes.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  onSwap(card.ex_id, sub.id);
                  setShowSwap(false);
                }}
                className="rounded-xl border border-[var(--border-hi)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                {sub.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {showFeel && (
        <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Dolor (0–3):</span>
            <div className="flex gap-1">
              {([0, 1, 2, 3] as Pain[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPain(p)}
                  className={`h-7 w-7 rounded-lg border font-semibold cursor-pointer ${
                    pain === p
                      ? 'border-[var(--gold-border)] bg-[var(--gold-bg)] text-[var(--gold)]'
                      : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--muted)]">Técnica (1–5):</span>
            <div className="flex gap-1">
              {([1, 2, 3, 4, 5] as Tech[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTech(t)}
                  className={`h-7 w-7 rounded-lg border font-semibold cursor-pointer ${
                    tech === t
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Resumen de series hechas en este ejercicio */}
      {card.done.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
          {card.done.map((s) => (
            <span
              key={s.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[var(--text-soft)]"
            >
              S{s.set_idx}: {unit !== 'min' ? `${s.kg}×` : ''}
              {s.reps}
              {s.source === 'watch_import' ? ' · FIT' : s.source === 'watch' ? ' · Reloj' : ' · Web'}
              {s.hr_avg ? ` · ♥${s.hr_avg}` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
