'use client';
import Link from 'next/link';
import { useState } from 'react';
import { epley, roundTo } from '@/engines/math';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { UI_EVENTS } from '@/ui/Account';
import { invalidateCachePaths, useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';

type Option = {
  id: string;
  name: string;
  known: boolean;
  suggested: boolean;
  inPlan: boolean;
  estimate?: number;
};
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const format = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const input =
  'mt-1 block w-full min-h-12 rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] px-3 text-base text-[var(--text)]';

export function CalibrateSheet({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  return (
    <BottomSheet open onClose={onClose} title="Calibrar fuerza">
      <CalibrationForm onSaved={onSaved} />
      <Link
        href="/calibrar"
        className="mt-2 flex min-h-11 items-center justify-between text-sm font-medium text-[var(--accent)]"
      >
        Ver mis máximos estimados <span>→</span>
      </Link>
    </BottomSheet>
  );
}

export function CalibrationForm({ onSaved }: { onSaved?: (msg: string) => void }) {
  const { data, loading, error, refetch, mutate } = useApi<Option[]>('/api/calibration');
  const [selected, select] = useState('');
  const [search, query] = useState('');
  const [weight, setWeight] = useState('');
  const [count, setCount] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, report] = useState('');
  const ex = data?.find((e) => e.id === selected);
  const kg = /^\d+(?:[.,]\d+)?$/.test(weight.trim()) ? Number(weight.replace(',', '.')) : 0;
  const reps = /^\d+$/.test(count) ? Number(count) : 0;
  const estimate = kg > 0 && kg <= 1000 && reps >= 1 && reps <= 30 ? roundTo(epley(kg, reps, 1), 0.01) : null;
  function choose(id: string) {
    select(id);
    setWeight('');
    setCount('');
    report('');
  }
  async function save() {
    if (!ex || !estimate || saving) return;
    if (pendingCount() || !navigator.onLine)
      return report('Conéctate y sincroniza las series pendientes antes de guardar.');
    setSaving(true);
    const res = await api<{ e1rm: number }>('/api/calibration', {
      method: 'POST',
      body: JSON.stringify({ ex_id: ex.id, kg, reps }),
    });
    setSaving(false);
    if (!res.ok)
      return report(
        res.error.status
          ? res.error.message
          : 'No pudimos confirmar el guardado. Revisa tus máximos antes de repetir.',
      );
    invalidateCachePaths(['/api/session','/api/progress','/api/calibration']);
    window.dispatchEvent(new Event(UI_EVENTS.profileUpdated));
    const value = res.data.e1rm;
    const message = ex.name + ' · Máximo estimado: ' + format(value) + ' kg. Referencia guardada.';
    if (onSaved) return onSaved(message);
    mutate(
      (old) =>
        old?.map((o) => (o.id === ex.id ? { ...o, known: true, suggested: false, estimate: value } : o)) ??
        null,
    );
    choose('');
    query('');
    report(message);
  }
  if (!data)
    return (
      <p role="status">
        {loading ? 'Cargando ejercicios…' : error}
        <button className="ml-2 text-[var(--accent)]" hidden={loading} onClick={() => void refetch()}>
          Reintentar
        </button>
      </p>
    );
  if (!data.length) return <p>Tu plan no necesita calibración con pesas.</p>;
  const term = normalize(search);
  const list = term ? data.filter((e) => normalize(e.name).includes(term)) : data;
  return (
    <div className="space-y-3">
      {notice && (
        <p role="status" className="text-sm text-[var(--text)]">
          {notice}
        </p>
      )}
      {!ex ? (
        <>
          <label className="block text-sm">
            Busca el ejercicio que hiciste
            <input
              type="search"
              value={search}
              onChange={(e) => query(e.target.value)}
              className={input}
              placeholder="Ej. press inclinado"
            />
          </label>
          <div
            className={
              (onSaved ? 'max-h-52 overflow-auto ' : '') +
              'divide-y divide-[var(--border)] rounded-xl bg-[var(--surface)]'
            }
          >
            {!list.length && <p className="p-3 text-sm">Prueba con otra palabra.</p>}
            {list.map((o) => (
              <button
                key={o.id}
                className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm"
                onClick={() => choose(o.id)}
              >
                {o.name}
                <span className="shrink-0 text-xs text-[var(--accent)]">
                  {o.estimate
                    ? format(o.estimate) + ' kg'
                    : o.suggested
                      ? 'Sugerido'
                      : o.inPlan
                        ? 'En tu plan'
                        : '+'}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <fieldset disabled={saving} className="min-w-0 space-y-3 rounded-2xl bg-[var(--surface)] p-4">
          <button
            className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-semibold"
            onClick={() => choose('')}
          >
            {ex.name}
            <span className="text-xs text-[var(--accent)]">Cambiar</span>
          </button>
          <p className="text-sm text-[var(--muted)]">
            Usa una serie que hiciste con control, idealmente de 6 a 10 repeticiones.
          </p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label>
              Peso (kg)
              <input
                className={input}
                inputMode="decimal"
                placeholder="Ej. 40"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value);
                  report('');
                }}
              />
            </label>
            <label>
              Repeticiones
              <input
                className={input}
                inputMode="numeric"
                placeholder="Ej. 8"
                value={count}
                onChange={(e) => {
                  setCount(e.target.value);
                  report('');
                }}
              />
            </label>
          </div>
          <div aria-live="polite" className="text-sm">
            {estimate ? (
              <>
                <p>
                  Máximo estimado · <strong>{format(estimate)} kg</strong>
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Esta referencia ayuda a ajustar tus próximas cargas. No es el peso que debes levantar.
                  {ex.estimate
                    ? ' Sustituye la referencia de ' + format(ex.estimate) + ' kg y conserva tu historial.'
                    : ''}
                </p>
              </>
            ) : weight && count ? (
              'Escribe un peso positivo y entre 1 y 30 repeticiones enteras.'
            ) : null}
          </div>
          {estimate && (
            <p className="text-xs text-[var(--muted)]">
              Si tienes que corregir tu último entrenamiento, hazlo antes de guardar. Después quedará cerrado.
            </p>
          )}
          <Button full loading={saving} disabled={!estimate} onClick={save}>
            Guardar referencia
          </Button>
        </fieldset>
      )}
      {!onSaved && (
        <details className="text-sm text-[var(--muted)]">
          <summary className="cursor-pointer py-3">¿Cómo se estima mi máximo?</summary>Calculamos cuánto
          podrías levantar una vez a partir de tu serie. Para varias repeticiones estimamos que quedaba una
          más. Es una aproximación. Tus próximas sesiones ayudan a afinarla.
        </details>
      )}
    </div>
  );
}

export function CalibrationView() {
  return (
    <>
      <h1 className="font-display text-2xl font-semibold">Calibrar fuerza</h1>
      <p className="text-sm text-[var(--muted)]">
        Una serie que ya hiciste nos ayuda a elegir tu peso inicial. No necesitas intentar tu máximo.
      </p>
      <CalibrationForm />
    </>
  );
}
