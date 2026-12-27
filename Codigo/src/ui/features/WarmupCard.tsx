'use client';
import dynamic from 'next/dynamic';
import type { SessionDTO } from '@/types/contracts';
const RampGuide = dynamic(() => import('./RampGuide').then((m) => m.RampGuide));
import { readPref, writePref } from '@/lib/clientPrefs';

import { Check, Flame, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dismissWarmup, warmupDay } from '@/lib/warmupStorage';
import { DEFAULT_WARMUP_ITEMS } from '@/config/constants';
import { UI_EVENTS, useAccount } from '@/ui/Account';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

import type { Warmup, WarmupItem } from '@/lib/warmup';
const cfgKey = (accountId: string, dayKey: string) => `gym.warmup.cfg:${accountId}:${dayKey}`;
export interface WarmupCardProps {
  exercises: SessionDTO['items'];
  warmup?: Warmup;
  home?: boolean;
  onChange: (patch: Warmup) => void;
  run?: string;
  date: string;
  dayKey: string;
  doneSets: number;
  disabled?: boolean;
}

export function WarmupCard({
  exercises,
  warmup,
  home,
  onChange,
  run,
  date,
  dayKey,
  doneSets,
  disabled = false,
}: WarmupCardProps) {
  const { id } = useAccount();
  const [legacy] = useState(() => readPref<WarmupItem[]>(cfgKey(id, dayKey)));
  const items =
    warmup?.items ??
    (Array.isArray(legacy) &&
    legacy.length &&
    legacy.every((x) => typeof x?.name === 'string' && typeof x.id === 'string' && Number.isInteger(x.sets))
      ? legacy
      : DEFAULT_WARMUP_ITEMS.map((x) => ({ ...x })));
  const [dismissedToday, setDismissedToday] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [ramp, setRamp] = useState(false);
  const [editing, setEditing] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');

  const { data: catalog } = useApi<{ id: string; name: string; step_kg: number }[]>(
    sheetOpen && editing ? '/api/plans?exercises' : null,
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (location.hash === '#calentamiento') {
        setSheetOpen(true);
        history.replaceState(history.state, '', location.pathname + location.search);
      }
      setDismissedToday(
        Boolean(warmup?.state) ||
          warmupDay(id, date).doneKeys.includes((run ?? '') + ':' + dayKey) ||
          warmupDay(id, date).doneKeys.includes(dayKey),
      );
      setChecked({});
    }, 0);
    return () => window.clearTimeout(t);
  }, [id, date, dayKey, run, warmup?.state]);

  useEffect(() => {
    const onOpen = () => setSheetOpen(true);
    window.addEventListener(UI_EVENTS.openWarmup, onOpen);
    return () => window.removeEventListener(UI_EVENTS.openWarmup, onOpen);
  }, []);

  const persistItems = (next: WarmupItem[]) => {
    writePref(cfgKey(id, dayKey), next);
    onChange({ items: next });
  };
  const dismissForToday = (state: 'done' | 'skipped') => {
    setDismissedToday(true);
    setSheetOpen(false);
    dismissWarmup(id, date, (run ?? '') + ':' + dayKey);
    onChange({ state, ...(!home && !warmup?.items && Array.isArray(legacy) ? { items } : {}) });
  };

  // Se oculta automáticamente hoy si ya se omitió/completó O si inició la rutina (doneSets >= 1).
  // Al día siguiente (nueva fecha), vuelve a mostrarse limpio.
  if (home)
    return disabled || dismissedToday || doneSets > 0 ? null : (
      <Card className="flex items-center gap-3">
        <p className="flex-1 text-sm">Marcha suave en el sitio y mueve los brazos. ¡Fuera pereza!</p>
        <button
          type="button"
          className="min-h-11 text-sm text-[var(--accent)]"
          onClick={() => dismissForToday('done')}
        >
          ✓ Listo
        </button>
        <button
          type="button"
          className="min-h-11 text-xs text-[var(--muted)]"
          onClick={() => dismissForToday('skipped')}
        >
          Omitir
        </button>
      </Card>
    );
  const visibleCard = !disabled && !dismissedToday && doneSets === 0;
  const totalWarmupSets = items.reduce((sum, it) => sum + it.sets, 0);
  const filteredCatalog = (items.length >= 20 ? [] : (catalog ?? [])).filter(
    (ex) =>
      (!search.trim() || ex.name.toLowerCase().includes(search.trim().toLowerCase())) &&
      !items.some((it) => it.ex_id === ex.id),
  );

  return (
    <>
      {visibleCard && (
        <Card className="space-y-2.5 border-[var(--gold-border)] bg-[var(--card)]">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setSheetOpen(true);
              }}
              className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--gold-bg)] text-[var(--fire)]">
                <Flame size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text)]">Calentamiento inicial</p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {items.map((it) => `${it.sets}× ${it.name}`).join(' · ')}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => dismissForToday('skipped')}
              className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] cursor-pointer"
            >
              Omitir
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
            <span>Opcional ({totalWarmupSets} series suaves · no suman volumen)</span>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setSheetOpen(true);
              }}
              className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              Abrir / Editar
            </button>
          </div>
        </Card>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => {
          setEditing(false);
          setSheetOpen(false);
        }}
        title="Calentamiento inicial"
      >
        <div className="space-y-4">
          {!editing && exercises.some((it) => !it.home && it.is_compound && it.prediction.kg > 0) && (
            <div className="flex rounded-xl bg-[var(--surface)] p-1">
              {['Mis ejercicios', 'Aproximación'].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  className="min-h-11 flex-1 rounded-lg text-xs aria-pressed:bg-[var(--card)] aria-pressed:text-[var(--accent)]"
                  aria-pressed={ramp === Boolean(i)}
                  onClick={() => setRamp(Boolean(i))}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {ramp ? (
            <RampGuide items={exercises} />
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--muted)]">
                  Activa articulaciones y sistema nervioso antes de tu primera serie. No cuenta como volumen
                  efectivo.
                </p>
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent)] cursor-pointer"
                >
                  <Pencil size={12} />
                  {editing ? 'Listo' : 'Personalizar'}
                </button>
              </div>

              <div className="space-y-2">
                {items.map((it) => {
                  const done = Boolean(checked[it.id]);
                  return (
                    <div
                      key={it.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                        done
                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--surface)]'
                      }`}
                    >
                      {!editing ? (
                        <button
                          type="button"
                          onClick={() => setChecked((prev) => ({ ...prev, [it.id]: !prev[it.id] }))}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                              done
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                                : 'border-[var(--border-hi)] bg-[var(--card)]'
                            }`}
                          >
                            {done && <Check size={13} />}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--text)]">
                              {it.sets} series · {it.name}
                            </p>
                            {it.note && <p className="text-[11px] text-[var(--muted)]">{it.note}</p>}
                          </div>
                        </button>
                      ) : (
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[var(--text)]">{it.name}</span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                persistItems(
                                  items.map((x) =>
                                    x.id === it.id ? { ...x, sets: Math.max(1, x.sets - 1) } : x,
                                  ),
                                )
                              }
                              className="h-8 w-8 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm font-semibold cursor-pointer"
                            >
                              −
                            </button>
                            <span className="w-6 text-center text-xs font-semibold tabular-nums">
                              {it.sets}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                persistItems(
                                  items.map((x) =>
                                    x.id === it.id ? { ...x, sets: Math.min(5, x.sets + 1) } : x,
                                  ),
                                )
                              }
                              className="h-8 w-8 rounded-lg bg-[var(--card)] border border-[var(--border)] text-sm font-semibold cursor-pointer"
                            >
                              +
                            </button>
                            {items.length > 1 && (
                              <button
                                type="button"
                                aria-label={`Quitar ${it.name}`}
                                onClick={() => persistItems(items.filter((x) => x.id !== it.id))}
                                className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] cursor-pointer"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {editing && (
                <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-inset)] p-3">
                  <p className="text-xs font-semibold text-[var(--text)]">Agregar del banco de ejercicios</p>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar ejercicio para calentar este día…"
                    className="w-full min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-xs text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {filteredCatalog.slice(0, 14).map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() =>
                          persistItems([
                            ...items,
                            { id: `w-${ex.id}-${Date.now()}`, ex_id: ex.id, name: ex.name, sets: 2 },
                          ])
                        }
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-soft)] hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <span className="truncate">{ex.name}</span>
                        <Plus size={13} className="shrink-0 text-[var(--accent)]" />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => persistItems(DEFAULT_WARMUP_ITEMS.map((x) => ({ ...x })))}
                    className="inline-flex items-center gap-1 pt-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <RotateCcw size={12} /> Restaurar predeterminado (2× Dominadas, Fondos, Abdomen)
                  </button>
                </div>
              )}
            </>
          )}
          {!editing && (
            <div className="flex gap-2">
              <Button full onClick={() => dismissForToday('done')}>
                Listo · Empezar rutina
              </Button>
            </div>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
