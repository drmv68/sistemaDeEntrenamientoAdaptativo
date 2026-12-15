'use client';
import { warmup } from '@/engines/recovery';
import { showEffort } from '@/lib/workoutDisplay';
import { useState } from 'react';
import { unitFor } from '@/engines/units';
import { SET_DEFAULTS, STEP_OPTIONS } from '@/config/constants';
import { COPY } from '@/config/copy';
import { MUSCLE_LABEL } from '@/config/muscles';
import type { Pain, SessionItemDTO, SetLog, Tech } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { NumberStepper } from '@/ui/primitives/NumberStepper';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';
import { useApi } from '@/ui/hooks/useApi';
import { SwapSheet } from './SwapSheet';

function MediaHint({ query }: { query?: string }) {
  const path = query ? `/api/proxy/media?q=${encodeURIComponent(query)}` : null;
  const { data } = useApi<{ name: string; gifUrl: string }>(path, { revalidateOnFocus: false });
  const { data: guide } = useApi<{ name: string; url: string } | null>(
    query ? '/api/proxy/wger?q=' + encodeURIComponent(query) : null,
    { revalidateOnFocus: false },
  );
  if (!data?.gifUrl && !guide) return null;
  return (
    <>
      {guide && (
        <a className="block py-2 text-emerald-300" href={guide.url} target="_blank" rel="noreferrer">
          wger · {guide.name} ↗
        </a>
      )}
      {data?.gifUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.gifUrl}
          alt={data.name}
          loading="lazy"
          className="mt-2 h-36 w-full rounded-xl border border-white/10 bg-black/40 object-contain"
        />
      )}
    </>
  );
}

export interface ExerciseCardProps {
  item: SessionItemDTO;
  muscleTrained?: boolean;
  disabled?: boolean;
  correctable?: boolean;
  onSet: (set: SetLog) => void;
  onUndo?: (s: SetLog) => void;
  onStep?: (step: number) => void;
  onSwap: (fromExId: string, toExId: string, permanent: boolean) => void;
}

export function ExerciseCard({
  item,
  muscleTrained = false,
  correctable,
  disabled = false,
  onSet,
  onSwap,
  onStep,
  onUndo,
}: ExerciseCardProps) {
  const { vibrate } = useHaptics();
  const timer = useRestTimer();
  const unit = unitFor(item.ex_id);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [effort, setEffort] = useState<number | null>(null);
  const [kg, setKg] = useState(item.prediction.kg);
  const [reps, setReps] = useState(item.prediction.reps);
  const [skipWarmup, setSkipWarmup] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [pain, setPain] = useState<Pain>(SET_DEFAULTS.pain);
  const [tech, setTech] = useState<Tech>(SET_DEFAULTS.tech);
  const [expandedDone, setExpandedDone] = useState(false);

  const targetSets = item.prediction.sets;
  const doneCount = item.done.length;
  const completed = doneCount >= targetSets;
  const ramp =
    !muscleTrained && !skipWarmup && !disabled && !doneCount && unit === 'reps' && item.is_compound
      ? warmup(kg, item.step_kg)
      : [];

  const logCurrentSet = () => {
    if ((disabled && !(correctable && editing)) || (completed && !editing)) return;
    if (
      unit === 'reps' &&
      item.prediction.kg > 0 &&
      kg > 1.5 * item.prediction.kg &&
      !confirm('La carga supera en más de 50 % la sugerida. ¿Registrar ' + kg + ' kg?')
    )
      return;
    vibrate('done');
    const setLog: SetLog = {
      id:
        editing?.id ??
        (typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${item.ex_id}-${Date.now()}`),
      ex_id: item.ex_id,
      set_idx: editing?.set_idx ?? doneCount + 1,
      kg,
      reps,
      rir: effort ?? item.prediction.rir,
      effort_reported: effort !== null,
      pain,
      tech,
      done_at: editing?.done_at ?? new Date().toISOString(),
    };
    onSet(setLog);
    setEditing(null);
    if (!editing) {
      if (doneCount + 1 < targetSets) timer.start(item.plan.rest_s);
      else timer.skip();
    }
    setEffort(null);
    setPain(0);
    setTech(4);
    setIssueOpen(false);
  };

  if (completed && !expandedDone) {
    const last = item.done[item.done.length - 1];
    return (
      <Card
        state="solid"
        onClick={() => setExpandedDone(true)}
        className="flex items-center justify-between py-3 opacity-80 transition-all duration-200 cursor-pointer"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[#F4F4F5]">{item.name}</p>
          <p className="text-xs tabular-nums text-[#A1A1AA]">
            {doneCount} × {last?.reps ?? reps} {unit} {unit !== 'min' && '· ' + (last?.kg ?? kg) + ' kg'} ✓
          </p>
        </div>
        <span className="text-xs font-medium text-[#10B981]">{COPY.session.done}</span>
      </Card>
    );
  }

  return (
    <>
      <Card
        state={item.prediction.action === 'cut_pain' ? 'fire' : undefined}
        className="space-y-3.5 transition-all duration-200"
      >
        <div className="flex items-start justify-between gap-2">
          <SmartDisclosure
            title={item.name}
            trigger={
              <div className="text-left">
                <span className="inline-block rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-[#A1A1AA]">
                  {MUSCLE_LABEL[item.chip]}
                </span>
                <h2 className="mt-1 text-base font-semibold leading-snug underline decoration-white/15 underline-offset-4">
                  {item.name}
                </h2>
              </div>
            }
            simple={() => (
              <div className="space-y-1.5">
                <p>{item.layer1.tip}</p>
                <p className="text-xs text-[#A1A1AA]">
                  Objetivo: {targetSets} series de {item.plan.rep_min}–{item.plan.rep_max} {unit}.
                </p>
                <MediaHint query={item.layer1.media_query} />
              </div>
            )}
            tech={() => (
              <div className="space-y-1">
                <p>{item.layer2.tech}</p>
                {item.prediction.evidence && (
                  <p className="text-xs text-zinc-300">
                    {item.prediction.evidence.level} · {item.prediction.evidence.steps}{' '}
                    {item.prediction.evidence.steps === 1 ? 'incremento' : 'incrementos'} de {item.step_kg}{' '}
                    kg. {item.prediction.evidence.hits} de {item.prediction.evidence.total} marcas recientes
                    alcanzaron la fuerza estimada necesaria ({item.prediction.evidence.required} kg).
                    {item.prediction.evidence.assumed &&
                      ' Se usó el esfuerzo objetivo porque no lo registraste.'}
                  </p>
                )}
                <p className="text-[#E4E4E7]">{item.layer2.science}</p>
              </div>
            )}
          />

          <div className="flex items-center gap-1 pt-1" aria-label={`Series ${doneCount} de ${targetSets}`}>
            {Array.from({ length: targetSets }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full transition-colors ${
                  i < doneCount ? 'bg-[#10B981]' : 'bg-white/15'
                }`}
              />
            ))}
          </div>
        </div>

        <p className="text-xs text-[#A1A1AA]">{item.prediction.reason_simple}</p>

        {item.layer2.e1rm !== null && unit === 'reps' && (
          <p className="text-xs text-zinc-400">Última fuerza estimada · {item.layer2.e1rm} kg</p>
        )}
        {ramp.length > 0 && (
          <div className="flex items-start justify-between gap-2 text-xs">
            <details className="min-w-0 flex-1">
              <summary className="w-fit cursor-pointer rounded-full bg-emerald-400/10 px-3 py-2.5 text-emerald-300">
                Calentamiento
              </summary>
              <div className="mt-2 flex gap-1.5">
                {ramp.map((r) => (
                  <div className="flex-1 rounded-lg bg-white/5 p-2 text-center tabular-nums" key={r.percent}>
                    <p className="text-zinc-400">{r.percent} %</p>
                    <p className="mt-1">{r.load} kg</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-zinc-400">Opcional · No suma series efectivas.</p>
            </details>
            <button type="button" className="min-h-10 px-2 text-zinc-400" onClick={() => setSkipWarmup(true)}>
              Omitir
            </button>
          </div>
        )}
        {item.done.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {item.done.map((s) => (
              <button
                key={s.id}
                disabled={disabled && !correctable}
                className="min-h-10 rounded-xl bg-white/5 px-3 text-xs aria-pressed:bg-emerald-800"
                aria-pressed={editing?.id === s.id}
                onClick={() => {
                  setEditing(s);
                  setKg(s.kg);
                  setReps(s.reps);
                  setEffort(s.effort_reported !== false ? s.rir : null);
                  setPain(s.pain);
                  setTech(s.tech);
                }}
              >
                {s.set_idx} · {unit !== 'min' && s.kg + ' kg × '}
                {s.reps} {unit}
              </button>
            ))}
            {!disabled && onUndo && (
              <button
                className="text-xs text-amber-300"
                onClick={() => {
                  setEditing(null);
                  onUndo(item.done.at(-1)!);
                }}
              >
                Deshacer última
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 max-[420px]:[&>div]:w-full max-[420px]:[&>div]:flex-row max-[420px]:[&>div]:justify-between">
          {unit !== 'min' && (
            <NumberStepper label="Peso" value={kg} step={item.step_kg} unit="kg" onChange={setKg} />
          )}
          <NumberStepper
            label={unit === 'reps' ? 'Reps' : unit === 'min' ? 'Minutos' : 'Metros'}
            value={reps}
            step={1}
            min={1}
            max={100}
            onChange={setReps}
          />
        </div>

        {showEffort(unit, doneCount + 1, targetSets, Boolean(editing)) && (!disabled || editing) && (
          <fieldset className="space-y-2">
            <legend className="text-xs text-zinc-300">¿Cuántas más podías hacer?</legend>
            <div className="grid grid-cols-6 gap-1">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  className="min-h-11 rounded-xl bg-white/5 text-sm aria-pressed:bg-emerald-800"
                  aria-pressed={effort === n}
                  onClick={() => setEffort(effort === n ? null : n)}
                >
                  {n === 5 ? '5+' : n}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-400">
              {effort === null
                ? 'Opcional · Si lo omites usamos la meta de ' + item.prediction.rir
                : effort === 0
                  ? 'Al límite'
                  : 'En reserva · ' + effort}
            </p>
          </fieldset>
        )}

        <div className="flex items-center gap-2">
          <Button
            full
            size="lg"
            disabled={disabled ? !(correctable && editing) : completed && !editing}
            onClick={logCurrentSet}
          >
            {editing
              ? 'Corregir serie ' + editing.set_idx
              : '✓ Serie ' + Math.min(doneCount + 1, targetSets) + ' de ' + targetSets}
          </Button>
          {editing && (
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
          )}
          {completed && !editing && (
            <Button variant="ghost" onClick={() => setExpandedDone(false)}>
              Ocultar
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => setIssueOpen((v) => !v)}
            className="text-[#71717A] hover:text-[#A1A1AA] cursor-pointer"
          >
            {COPY.session.somethingWrong}
          </button>
          {!disabled && !doneCount && item.substitutes.length > 0 && (
            <button
              type="button"
              onClick={() => setSwapOpen(true)}
              className="text-[#71717A] hover:text-[#A1A1AA] cursor-pointer"
            >
              {COPY.session.busy}
            </button>
          )}
        </div>

        {issueOpen && (
          <div className="space-y-2 rounded-xl border border-white/[0.06] bg-black/35 p-3 text-xs">
            {onStep && !disabled && unit !== 'min' && (
              <label className="text-xs text-zinc-400">
                Incremento
                <select
                  className="ml-2 bg-zinc-900 p-2"
                  value={item.step_kg}
                  onChange={(e) => onStep(Number(e.target.value))}
                >
                  {[...new Set([item.step_kg, ...STEP_OPTIONS])].map((n) => (
                    <option key={n} value={n}>
                      {n} kg
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex items-center justify-between">
              <span className="text-[#A1A1AA]">Dolor articular (0–3):</span>
              <div className="flex gap-1">
                {([0, 1, 2, 3] as Pain[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPain(p)}
                    className={`h-8 w-8 rounded-lg border cursor-pointer ${
                      pain === p ? 'border-[#F59E0B] text-[#F59E0B]' : 'border-white/10 text-[#A1A1AA]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#A1A1AA]">Calidad técnica (1–5):</span>
              <div className="flex gap-1">
                {([1, 2, 3, 4, 5] as Tech[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTech(t)}
                    className={`h-8 w-8 rounded-lg border cursor-pointer ${
                      tech === t ? 'border-[#10B981] text-[#10B981]' : 'border-white/10 text-[#A1A1AA]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      <SwapSheet
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        exerciseName={item.name}
        substitutes={item.substitutes}
        onSwap={(toId, permanent) => onSwap(item.ex_id, toId, permanent)}
      />
    </>
  );
}
