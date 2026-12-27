'use client';
import { unitNames } from '@/engines/home';
import { MovementTimer } from './MovementTimer';
import { unusualSet } from '@/engines/loadChecks';
import { RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { hasLegacyDefaults } from '@/engines/evidence';
import { SET_DEFAULTS, STEP_OPTIONS } from '@/config/constants';
import { COPY } from '@/config/copy';
import { MUSCLE_LABEL } from '@/config/muscles';
import { unitFor } from '@/engines/units';
import type { Pain, SessionItemDTO, SetLog, Tech } from '@/types/contracts';
import { PlainLanguageAdapter } from '@/engines/PlainLanguageAdapter';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { ExerciseGuide } from './ExerciseGuide';
import { useHaptics } from '@/ui/hooks/useHaptics';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { NumberStepper } from '@/ui/primitives/NumberStepper';
import { useConfirm } from '@/ui/primitives/ConfirmSheet';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';
import { SwapSheet } from './SwapSheet';

const PAIN_HINTS: Record<Pain, string> = {
  0: 'Sin molestia',
  1: 'Leve · normal',
  2: 'Moderado · ajustaremos la carga',
  3: 'Fuerte · bajará peso y sugerirá cambio',
};

export interface ExerciseCardProps {
  restSeconds?: number;
  item: SessionItemDTO;
  disabled?: boolean;
  correctable?: boolean;
  review?: 'closing' | 'last' | 'closed';
  onSet: (set: SetLog) => void;
  onUndo?: (s: SetLog) => void;
  onStep?: (step: number) => void;
  onRevertOverride?: (key: string) => void;
  onSwap: (fromExId: string, toExId: string, permanent: boolean) => void;
}

export function ExerciseCard({
  restSeconds,
  item,
  correctable,
  review,
  disabled = false,
  onSet,
  onSwap,
  onStep,
  onRevertOverride,
  onUndo,
}: ExerciseCardProps) {
  const { vibrate } = useHaptics();
  const timer = useRestTimer();
  const home = item.home;
  const unit = home?.unit ?? unitFor(item.ex_id);
  const weighted = !home && unit !== 'min';
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [manualKg, setKg] = useState<number | null>(null);
  const [manualReps, setReps] = useState<number | null>(null);
  // Al cambiar objetivo o medidas se actualiza la propuesta y se conserva cualquier ajuste manual.
  const kg = home ? 0 : manualKg ?? item.done.at(-1)?.kg ?? item.prediction.kg;
  const reps = manualReps ?? (review ? item.done.at(-1)?.reps : undefined) ?? item.prediction.reps;
  const [issueOpen, setIssueOpen] = useState(false);
  const [swapOpen, setSwapOpen] = useState(false);
  const [pain, setPain] = useState<Pain | null>(SET_DEFAULTS.pain);
  const [tech, setTech] = useState<Tech | null>(SET_DEFAULTS.tech);
  const [effort, report] = useState<SetLog['homeEffort']>(null);
  const [expandedDone, setExpandedDone] = useState(false);

  const resetEdit = () => {
    setEditing(null);
    setKg(null);
    setReps(null);
    setPain(SET_DEFAULTS.pain);
    setTech(SET_DEFAULTS.tech);
    report(null);
  };

  const targetSets = item.prediction.sets;
  const doneCount = item.done.length;
  const completed = doneCount >= targetSets;

  const canAdd = review === 'closed' && correctable && !completed && item.split !== 'previous';
  const canLog = disabled ? Boolean(correctable && (editing || canAdd)) : !completed || !!editing;
  const timed = !review && !disabled && !editing && !completed &&
    (unit === 's' || unit === 'min');

  const ask = useConfirm();
  const logCurrentSet = async () => {
    if (!canLog) return;
    if (
      weighted && unit === 'reps' &&
      unusualSet(kg, reps, item.prediction.kg, item.prediction.reps) &&
      !(await ask({
        title: '¿Registrar ' + kg + ' kg × ' + reps + ' repeticiones?',
        message: 'Es distinto de lo previsto. Comprueba el peso y las repeticiones antes de guardar.',
        accept: 'Registrar',
      }))
    )
      return;
    vibrate('done');
    const wasEditing = Boolean(editing);
    // RIR 100 % automático vía EffortInferenceEngine (el usuario no pierde tiempo tocando RIR)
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
      rir: item.prediction.rir,
      effort_reported: false,
      ...(home ? {homeEffort:effort} : {}),
      ratings_explicit: true,
      pain,
      tech,
      revision: editing ? (editing.revision ?? 0) : undefined,
      done_at: editing?.done_at ?? new Date().toISOString(),
    };
    onSet(setLog);
    setEditing(null);
    // Al guardar, la última serie es la referencia, incluso tras una corrección sincronizada.
    setKg(null);
    if (wasEditing || review) {
      setReps(null);
    } else {
      timer.start(restSeconds ?? item.plan.rest_s);
    }
    setPain(SET_DEFAULTS.pain);
    setTech(SET_DEFAULTS.tech);
    report(null);
    setIssueOpen(false);
  };

  if (!review && completed && !expandedDone) {
    const last = item.done[item.done.length - 1];
    return (
      <Card
        state="solid"
        onClick={() => setExpandedDone(true)}
        className="flex items-center justify-between py-3 opacity-85 transition-all duration-200 cursor-pointer"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[var(--text)]">{item.name}</p>
          <p className="text-xs tabular-nums text-[var(--muted)]">
            {doneCount} × {last?.reps ?? reps} {unit} {weighted && '· ' + (last?.kg ?? kg) + ' kg'} ✓
          </p>
        </div>
        <span className="text-xs font-semibold text-[var(--accent)]">{COPY.session.done}</span>
      </Card>
    );
  }

  return (
    <>
      <Card
        state={item.prediction.action === 'cut_pain' ? 'fire' : undefined}
        className="space-y-3.5 transition-all duration-200"
      >
        {!review && <>
        <div className="flex items-start justify-between gap-2">
          <SmartDisclosure
            title={item.name}
            trigger={
              <div className="text-left">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-block rounded-full bg-[var(--secondary-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--secondary)]">
                    {MUSCLE_LABEL[item.chip]}
                  </span>
                  {item.adapted && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold-bg)] border border-[var(--gold-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--gold)]">
                      <Sparkles size={10} /> Adaptado
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-base font-semibold leading-snug text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4">
                  {item.name}
                </h2>
              </div>
            }
            simple={() => (
              <div className="space-y-1.5">
                <p>{item.layer1.tip}</p>
                <p className="text-xs text-[var(--muted)]">
                  {item.prediction.reps > item.plan.rep_max
                    ? `Hoy sugerimos ${item.prediction.reps} ${unit} por serie. El rango habitual es de ${item.plan.rep_min} a ${item.plan.rep_max}.`
                    : `${targetSets} ${targetSets === 1 ? 'serie' : 'series'} de ${item.plan.rep_min}–${item.plan.rep_max} ${unit}.`}
                </p>
                {item.adapted && (
                  <div className="rounded-xl bg-[var(--gold-bg)] p-2.5 text-xs text-[var(--gold)] space-y-1.5">
                    <p>{item.adapted.reason}</p>
                    <p className="opacity-85">
                      Plan base: {item.adapted.base_sets} series · {item.adapted.base_rep_min}–
                      {item.adapted.base_rep_max} reps.
                    </p>
                    {onRevertOverride && (
                      <button
                        type="button"
                        onClick={() => onRevertOverride(item.adapted!.key)}
                        className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                      >
                        <RotateCcw size={11} /> Volver al plan original
                      </button>
                    )}
                  </div>
                )}

              </div>
            )}
            tech={() => (
              <div className="space-y-1">
                {!home && <p>El máximo teórico estima cuánto levantarías una vez. Sigue el peso indicado para tu serie.</p>}
                <p>{item.layer2.tech}</p>
                {item.inferred_rir !== undefined && (
                  <p className="text-xs text-[var(--text-soft)]">
                    Repeticiones que estimamos que te quedaban (RIR) ≈ {item.inferred_rir}.
                  </p>
                )}
                {item.prediction.evidence && (
                  <p className="text-xs text-[var(--muted)]">
                    {item.prediction.evidence.level} · {item.prediction.evidence.steps}{' '}
                    {item.prediction.evidence.steps === 1 ? 'incremento' : 'incrementos'} de {item.step_kg} kg
                    ({item.prediction.evidence.hits}/{item.prediction.evidence.total} marcas previas ≥{' '}
                    {item.prediction.evidence.required} kg e1RM).
                  </p>
                )}
                <p className="text-[var(--text-soft)]">{item.layer2.science}</p>
              </div>
            )}
          />


          <div role="img" className="flex items-center gap-1 pt-1" aria-label={`Series ${doneCount} de ${targetSets}`}>
            {Array.from({ length: targetSets }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-2 rounded-full transition-colors ${
                  i < doneCount ? 'bg-[var(--accent)]' : 'bg-[var(--border-hi)]'
                }`}
              />
            ))}
          </div>
        </div>

        {home && <p className="text-sm text-[var(--text-soft)]">
          {targetSets} {targetSets === 1 ? 'serie' : 'series'} · {item.plan.rep_min}{item.plan.rep_max !== item.plan.rep_min && '–' + item.plan.rep_max} {unitNames[unit].toLowerCase()}
          {home.perSide && ' por lado'}{home.material && ' · ' + home.material}
          {item.prediction.reps < item.plan.rep_min && <span className="block text-xs text-[var(--accent)]">Objetivo ajustado · {item.prediction.reps} {unit}</span>}
          {home.perSide && <span className="block text-xs text-[var(--muted)]">Marca la serie después de hacer ambos lados.</span>}
        </p>}
        <ExerciseGuide id={item.ex_id} home={home} chip={item.chip} key={item.ex_id} name={item.name} query={item.layer1.media_query} tip={item.layer1.tip} />
        <p className="text-xs text-[var(--muted)]">{home && item.done.some(s=>s.pain !== null && s.pain >= 2)
          ? 'Si sigue doliendo, detén el ejercicio.'
          : home && item.prediction.undoReps !== undefined && manualReps === item.prediction.undoReps
            ? 'Mantienes la cantidad anterior.' : item.prediction.reason_simple}</p>

        {item.layer2.e1rm !== null && unit === 'reps' && (
          <p className="text-[11px] text-[var(--faint)]">
            Máximo teórico ≈ <span className="font-medium text-[var(--muted)]">{item.layer2.e1rm} kg</span>
            {item.inferred_rir !== undefined &&
              ` · Última vez, ${PlainLanguageAdapter.reserve(item.inferred_rir)}`}
          </p>
        )}

        </>}

        {(!review || review === 'closed') && item.done.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {item.done.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={disabled && !correctable}
                className={`min-h-10 rounded-xl border px-3 text-xs font-medium tabular-nums cursor-pointer transition-colors ${
                  editing?.id === s.id
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-soft)]'
                }`}
                aria-pressed={editing?.id === s.id}
                onClick={() => {
                  setEditing(s);
                  report(s.homeEffort ?? null);
                  setKg(s.kg);
                  setReps(s.reps);
                  setPain(hasLegacyDefaults(s) ? null : s.pain);
                  setTech(hasLegacyDefaults(s) ? null : s.tech);
                }}
              >
                {s.set_idx} · {weighted && s.kg + ' kg × '}
                {s.reps} {unit}
              </button>
            ))}
            {!disabled && onUndo && (
              <button
                type="button"
                className="text-xs font-medium text-[var(--gold)] hover:underline cursor-pointer"
                onClick={() => {
                  resetEdit();
                  onUndo(item.done.at(-1)!);
                }}
              >
                Deshacer última
              </button>
            )}
          </div>
        )}

        {(review !== 'closed' || canLog) && <>
        {canAdd && !editing && <p className="text-sm">¿Hiciste la serie {doneCount + 1}? Ajusta lo que hiciste y guárdala.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 max-[420px]:[&>div]:w-full max-[420px]:[&>div]:flex-row max-[420px]:[&>div]:justify-between">
          {weighted && (
            <NumberStepper label="Peso" value={kg} step={item.step_kg} unit="kg" onChange={setKg} />
          )}
          <NumberStepper
            label={home ? unitNames[unit] + (home.perSide ? ' por lado' : '') : unit === 'reps' ? 'Reps' : unitNames[unit]}
            value={reps}
            step={1}
            min={1}
            max={100}
            onChange={setReps}
          />
        </div>

        {home?.mode === 'fuerza' && canLog &&
          (editing?.set_idx ?? doneCount + 1) === targetSets && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--muted)]">¿Cómo te fue?</span>
            {(['easy','hard'] as const).map(value=><button type="button" key={value} aria-pressed={effort===value}
              onClick={()=>report(effort===value ? null : value)}
              className="min-h-11 rounded-xl border border-[var(--border)] px-3 aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--accent)]">
              {value==='easy' ? 'Fácil' : 'Me costó'}
            </button>)}
          </div>
        )}
        {!review && home && !disabled && !editing && !doneCount && !item.split && (
          item.homeChoice && item.ex_id !== item.original_ex_id ?
            <button type="button" className="min-h-11 text-sm text-[var(--accent)]"
              onClick={()=>onSwap(item.ex_id,item.original_ex_id,false)}>Deshacer cambio de ejercicio</button>
          : item.prediction.undoReps !== undefined && manualReps === null ?
            <button type="button" className="min-h-11 text-sm text-[var(--accent)]"
              onClick={()=>setReps(item.prediction.undoReps!)}>Deshacer aumento</button> : null
        )}
        {!review && home && !disabled && !editing && !doneCount && !item.split && item.prediction.swap_to && item.prediction.swap_to !== home.harder &&
          item.substitutes.filter(s=>s.id===item.prediction.swap_to).map(sub=>
            <button key={sub.id} type="button" className="min-h-11 text-sm text-[var(--accent)]"
              onClick={()=>onSwap(item.ex_id,sub.id,false)}>Probar hoy · {sub.name} →</button>)}
        {timed ? (
          <MovementTimer
            key={doneCount + '-' + reps}
            seconds={unit === 's' ? reps : reps * 60}
            onStart={timer.skip}
            onConfirm={logCurrentSet}
            label={'Serie ' + (doneCount + 1) + ' de ' + targetSets}
          />
        ) : (
        <div className="flex items-center gap-2">
          <Button full size="lg" disabled={!canLog} onClick={logCurrentSet}>
            {editing ? 'Corregir serie ' + editing.set_idx
              : review === 'last' ? 'Ya la hice · Terminar'
              : review === 'closing' ? 'Ya hice la serie ' + (doneCount + 1)
              : review === 'closed' ? 'Guardar serie ' + (doneCount + 1) + ' de ' + targetSets
              : '✓ Serie ' + Math.min(doneCount + 1, targetSets) + ' de ' + targetSets}
          </Button>
          {editing && (
            <Button variant="ghost" onClick={resetEdit}>
              Cancelar
            </Button>
          )}
          {completed && !editing && (
            <Button variant="ghost" onClick={() => setExpandedDone(false)}>
              Ocultar
            </Button>
          )}
        </div>)}

        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => setIssueOpen((v) => !v)}
            className="text-[var(--faint)] hover:text-[var(--muted)] cursor-pointer"
          >
            {COPY.session.somethingWrong}
          </button>
          {!review && !disabled &&
            !completed &&
            !editing &&
            (!doneCount || item.plan.technique === 'normal') &&
            item.substitutes.length > 0 && (
              <button
                type="button"
                onClick={() => setSwapOpen(true)}
                className="text-[var(--faint)] hover:text-[var(--muted)] cursor-pointer"
              >
                {home ? 'Cambiar variante' : COPY.session.busy}
              </button>
            )}
        </div>

        {issueOpen && (
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3 text-xs">
            {onStep && !disabled && weighted && (
              <div className="space-y-1.5">
                <span className="text-[var(--muted)]">Salto de peso (kg):</span>
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([item.step_kg, ...STEP_OPTIONS])].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => onStep(n)}
                      className={`min-h-[32px] rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                        item.step_kg === n
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Dolor articular (0–3):</span>
                <div className="flex gap-1">
                  {([0, 1, 2, 3] as Pain[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPain(p)}
                      className={`h-8 w-8 rounded-lg border font-semibold cursor-pointer ${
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
              <p className="text-[11px] text-[var(--faint)]">
                {pain === null ? 'Sin evaluar' : home && pain >= 2 ? 'Detente si duele. No fuerces otra repetición.' : PAIN_HINTS[pain]}
              </p>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">Calidad técnica (1–5):</span>
              <div className="flex gap-1">
                {([1, 2, 3, 4, 5] as Tech[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTech(t)}
                    className={`h-8 w-8 rounded-lg border font-semibold cursor-pointer ${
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
        </>}
      </Card>

      <SwapSheet
        bodyweight={!!home}
        partial={Boolean(doneCount || item.split || item.turnSwap || item.substitutes.every(s => s.inferred))}
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        exerciseName={item.name}
        substitutes={item.substitutes}
        onSwap={(toId, permanent) => onSwap(item.ex_id, toId, permanent)}
      />
    </>
  );
}
