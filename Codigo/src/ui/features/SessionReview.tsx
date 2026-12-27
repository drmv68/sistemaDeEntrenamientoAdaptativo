'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { completion, missingSets } from '@/lib/sessionCompletion';
import type { SessionDTO, SetLog } from '@/types/contracts';
import { useApi } from '@/ui/hooks/useApi';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { ExerciseCard } from './ExerciseCard';

type Save = (session: SessionDTO, set: SetLog) => Promise<boolean>;
type ReviewProps = { session: SessionDTO; onSave: Save; busy: boolean };

export function FinishReview({
  session,
  busy,
  onCancel,
  onFinish,
  onSet,
}: {
  session: SessionDTO;
  busy: boolean;
  onCancel: () => void;
  onFinish: (missing: number) => void;
  onSet: (set: SetLog) => void;
}) {
  const { missing } = completion(session);
  const items = session.items.filter((i) => missingSets(i) > 0);
  const [chosen, choose] = useState('');
  const current = items.find((i) => i.ex_id === chosen) ?? items[0];
  if (!current) return null;
  return (
    <BottomSheet
      open
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={missing === 1 ? 'Te falta una serie' : 'Te faltan ' + missing + ' series'}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <p className="text-sm text-[var(--muted)]">
          Guarda solo las series que hiciste. Puedes ajustar los datos.
        </p>
        {items.length > 1 && (
          <select
            className="min-h-11 w-full rounded-xl bg-[var(--surface)] px-2 text-sm"
            aria-label="Ejercicio por revisar"
            value={current.ex_id}
            onChange={(e) => choose(e.target.value)}
          >
            {items.map((i) => (
              <option key={i.ex_id} value={i.ex_id}>
                {i.name} · {i.done.length}/{i.prediction.sets}
              </option>
            ))}
          </select>
        )}
        {items.length === 1 && <p className="font-semibold">{current.name}</p>}
        <ExerciseCard
          key={current.ex_id + ':' + current.done.length}
          item={current}
          review={missing === 1 ? 'last' : 'closing'}
          onSet={onSet}
          onSwap={() => {}}
        />
        <Button full variant="soft" onClick={onCancel}>
          Continuar entrenando
        </Button>
        <button
          className="min-h-11 w-full text-sm text-[var(--muted)] underline underline-offset-4"
          onClick={() => onFinish(missing)}
        >
          Terminar sin {missing === 1 ? 'completarla' : 'completarlas'}
        </button>
      </fieldset>
    </BottomSheet>
  );
}

export function ClosedReview({ session, onSave, busy }: ReviewProps) {
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState(false);
  const { missing } = completion(session);
  const items = [...session.items].sort((a, b) => missingSets(b) - missingSets(a));
  const save = async (set: SetLog) => {
    setNotice('Guardando…');
    setNotice(
      (await onSave(session, set)) ? 'Registro actualizado.' : 'Revisa el aviso de sincronización en Hoy.',
    );
  };
  const editable = session.correctable && !session.retroactive;
  return (
    <details
      onToggle={(e) => setExpanded(e.currentTarget.open)}
      className="group/registro rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm"
    >
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-2 font-medium text-[var(--accent)]">
        {editable && missing ? '¿Olvidaste registrar una serie?' : 'Ver registro del entrenamiento'}
        <ChevronDown className="transition-transform group-open/registro:rotate-180" size={16} />
      </summary>
      {editable && (
        <p className="pb-2 text-xs text-[var(--muted)]">
          Toca una serie para corregirla{missing ? ' o añade una que hiciste' : ''}. Disponible durante 24 h en tu último cierre.
        </p>
      )}
      <p role="status" className="text-xs text-[var(--accent)]">
        {notice}
      </p>
      {expanded &&
        items.map((item) => (
          <details key={item.ex_id} className="group/movimiento border-t border-[var(--border)]">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2">
              <span>{item.name}</span>
              <span className="flex shrink-0 items-center gap-1 tabular-nums text-[var(--muted)]">
                {item.done.length}/{item.prediction.sets}
                <ChevronDown className="transition-transform group-open/movimiento:rotate-180" size={14} />
              </span>
            </summary>
            <fieldset className="min-w-0 pb-2" disabled={busy}>
              {item.done.length || editable ? (
                <ExerciseCard
                  item={item}
                  review="closed"
                  disabled
                  correctable={editable}
                  onSet={(s) => void save(s)}
                  onSwap={() => {}}
                />
              ) : (
                <p>Sin series registradas.</p>
              )}
            </fieldset>
          </details>
        ))}
    </details>
  );
}

// Ayer solo se consulta a petición del usuario, incluso si hoy es día libre.
export function PreviousClose({
  previous,
  onSave,
  busy,
}: Omit<ReviewProps, 'session'> & { previous: NonNullable<SessionDTO['previousClose']> }) {
  const [open, setOpen] = useState(false);
  const { data, loading, refetch, error } = useApi<SessionDTO>(
    open ? '/api/session?date=' + previous.date + '&day=' + encodeURIComponent(previous.key) : null,
  );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-sm text-[var(--accent)]">
        Revisar el entrenamiento de ayer →
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Entrenamiento de ayer">
        {loading && !data ? (
          'Cargando…'
        ) : data?.closed && data.date === previous.date && data.day_key === previous.key ? (
          <>
            <p className="mb-3 text-sm">
              {data.day_label} · {completion(data).label}
            </p>
            <ClosedReview
              session={data}
              busy={busy}
              onSave={async (s, set) => {
                const saved = await onSave(s, set);
                await refetch();
                return saved;
              }}
            />
          </>
        ) : (
          error || 'El registro ya no está disponible.'
        )}
      </BottomSheet>
    </>
  );
}
