'use client';
import {
  Check,
  Copy,
  Download,
  HeartPulse,
  Radio,
  Upload,
  Watch,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import {
  bleHeartRateSupported,
  WATCH_PLATFORMS,
} from '@/lib/watchBridge';
import type {
  SetLog,
  WatchImportSummary,
  WatchPlatform,
  WatchPrefs,
  WatchSessionSnapshot,
} from '@/types/contracts';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { NumberStepper } from '@/ui/primitives/NumberStepper';
import { WatchActiveCard } from './WatchActiveCard';

export interface WatchSyncSheetProps {
  open: boolean;
  snapshot: WatchSessionSnapshot;
  bpm: number | null;
  hrAvg: number | null;
  hrPeak: number | null;
  transportLabel: string;
  onPushNow: () => Promise<'native' | 'realtime' | 'local'>;
  onConnectBle: () => Promise<{ deviceName: string }>;
  onWarmupState: (state: 'done' | 'skipped') => void;
  onLogSet: (exId: string, set: SetLog) => void;
  onUndoSet: (set: SetLog) => void;
  onSwap: (origExId: string, toExId: string) => void;
  onImported: () => void;
  onClose: () => void;
}

const PLATFORMS: WatchPlatform[] = ['apple', 'wearos', 'garmin', 'coros', 'huawei', 'ble_hr'];

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function WatchSyncSheet({
  open,
  snapshot,
  bpm,
  hrAvg,
  hrPeak,
  transportLabel,
  onPushNow,
  onConnectBle,
  onWarmupState,
  onLogSet,
  onUndoSet,
  onSwap,
  onImported,
  onClose,
}: WatchSyncSheetProps) {
  const [tab, setTab] = useState<'live' | 'export'>('live');
  const [prefs, setPrefs] = useState<WatchPrefs>({ platform: 'apple', auto_sync: true });
  const [intervalsText, setIntervalsText] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bleBusy, setBleBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [importPreview, setImportPreview] = useState<WatchImportSummary | null>(null);
  const [importEdits, setImportEdits] = useState<Record<string, { kg: number; reps: number }>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = window.setTimeout(() => {
      setError('');
      setMsg('');
      setCopied(false);
      setImportPreview(null);
    }, 0);
    void api<{ snapshot: WatchSessionSnapshot; prefs: WatchPrefs; intervals_text: string }>(
      `/api/watch?date=${encodeURIComponent(snapshot.date)}&day=${encodeURIComponent(snapshot.day_key)}`,
    ).then((res) => {
      if (!active || !res.ok) return;
      setPrefs(res.data.prefs);
      setIntervalsText(res.data.intervals_text);
    });
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [open, snapshot.date, snapshot.day_key]);

  const updatePrefs = async (next: WatchPrefs) => {
    setPrefs(next);
    setMsg('');
    const res = await api<{ prefs: WatchPrefs }>('/api/watch', {
      method: 'POST',
      body: JSON.stringify({ action: 'prefs', prefs: next }),
    });
    if (res.ok) {
      setPrefs(res.data.prefs);
      setMsg(
        next.auto_sync
          ? `${WATCH_PLATFORMS[next.platform].name} listo · sincronización automática activa.`
          : 'Preferencia de reloj guardada.',
      );
    }
  };

  const pushNow = async () => {
    setBusy(true);
    setMsg('');
    setError('');
    try {
      const mode = await onPushNow();
      setMsg(
        mode === 'native'
          ? 'Enviado directo al reloj por enlace local.'
          : mode === 'realtime'
            ? 'Actualizado en tiempo real en tus dispositivos.'
            : 'Tarjeta actualizada localmente. En iPhone requiere la app compañera o exportar .FIT.',
      );
    } finally {
      setBusy(false);
    }
  };

  const connectBle = async () => {
    if (bleBusy) return;
    setBleBusy(true);
    setError('');
    try {
      const { deviceName } = await onConnectBle();
      setMsg(`Sensor conectado: ${deviceName}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enlazar por Bluetooth.');
    } finally {
      setBleBusy(false);
    }
  };

  const handleFitUpload = async (file: File) => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const buf = await file.arrayBuffer();
      const res = await api<WatchImportSummary>('/api/watch', {
        method: 'POST',
        body: JSON.stringify({
          action: 'preview_fit',
          date: snapshot.date,
          day_key: snapshot.day_key,
          bytes_base64: toBase64(buf),
        }),
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setImportPreview(res.data);
      const map: Record<string, { kg: number; reps: number }> = {};
      for (const ex of res.data.matched_exercises) map[ex.ex_id] = { kg: ex.kg, reps: ex.reps };
      setImportEdits(map);
    } finally {
      setBusy(false);
    }
  };

  const confirmFitImport = async () => {
    if (!importPreview) return;
    setBusy(true);
    setError('');
    try {
      const adjustments = importPreview.matched_exercises.map((ex) => ({
        ex_id: ex.ex_id,
        kg: importEdits[ex.ex_id]?.kg ?? ex.kg,
        reps: importEdits[ex.ex_id]?.reps ?? ex.reps,
      }));
      const res = await api<{ ok: true }>('/api/watch', {
        method: 'POST',
        body: JSON.stringify({
          action: 'import_confirm',
          date: snapshot.date,
          day_key: snapshot.day_key,
          adjustments,
        }),
      });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setImportPreview(null);
      onImported();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const info = WATCH_PLATFORMS[prefs.platform];

  return (
    <BottomSheet open={open} onClose={onClose} title="Reloj y Tarjeta Viva">
      <div className="space-y-3.5">
        {/* Selector compacto de pestañas: Tarjeta Viva vs Exportar / Importar */}
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            onClick={() => setTab('live')}
            className={`min-h-10 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'live'
                ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Tarjeta Activa Viva
          </button>
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`min-h-10 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'export'
                ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Exportar / Importar
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {msg && (
          <p
            role="status"
            className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
          >
            {msg}
          </p>
        )}

        {tab === 'live' ? (
          <WatchActiveCard
            snapshot={snapshot}
            transportLabel={transportLabel}
            bpm={bpm}
            hrAvg={hrAvg}
            hrPeak={hrPeak}
            bleAvailable={bleHeartRateSupported()}
            onConnectBle={() => void connectBle()}
            onWarmupState={onWarmupState}
            onLogSet={onLogSet}
            onUndoSet={onUndoSet}
            onSwap={onSwap}
          />
        ) : (
          <div className="space-y-3">
            {/* Selector de reloj sin fricción (auto-sync activo por defecto) */}
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <Watch size={14} className="text-[var(--accent)]" /> Tu reloj
                </span>
                <button
                  type="button"
                  onClick={() => void updatePrefs({ ...prefs, auto_sync: !prefs.auto_sync })}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                    prefs.auto_sync
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--card)] text-[var(--muted)]'
                  }`}
                >
                  Auto-sync: {prefs.auto_sync ? 'Activo' : 'Manual'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {PLATFORMS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void updatePrefs({ ...prefs, platform: p })}
                    className={`min-h-[38px] rounded-xl border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                      prefs.platform === p
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                    }`}
                  >
                    {WATCH_PLATFORMS[p].name.split(' ')[0]}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                <strong className="text-[var(--text-soft)]">{info.name}:</strong> {info.hint}
              </p>
            </div>

            {/* Acciones de 1 toque */}
            <div className="space-y-2">
              <Button full size="sm" variant="soft" loading={busy} onClick={() => void pushNow()}>
                <Radio size={14} /> Sincronizar tarjeta con el reloj ahora
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`/api/watch?format=fit&date=${encodeURIComponent(snapshot.date)}&day=${encodeURIComponent(snapshot.day_key)}`}
                  download
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hi)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-border)]"
                >
                  <Download size={14} className="text-[var(--accent)]" /> Bajar .FIT
                </a>

                <button
                  type="button"
                  onClick={async () => {
                    if (!intervalsText) return;
                    await navigator.clipboard.writeText(intervalsText);
                    setCopied(true);
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hi)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-border)] cursor-pointer"
                >
                  {copied ? <Check size={14} className="text-[var(--accent)]" /> : <Copy size={14} />}
                  {copied ? 'Copiado' : 'Intervals.icu'}
                </button>
              </div>

              {bleHeartRateSupported() && (
                <Button full size="sm" variant="ghost" loading={bleBusy} onClick={() => void connectBle()}>
                  <HeartPulse size={14} /> Conectar banda / reloj BLE (BPM)
                </Button>
              )}
            </div>

            {/* Importación segura de sesión .FIT */}
            <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-inset)] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text)]">Importar al terminar</span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] cursor-pointer"
                >
                  <Upload size={12} /> Subir .FIT
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".fit"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFitUpload(f);
                    e.currentTarget.value = '';
                  }}
                />
              </div>

              {!importPreview ? (
                <p className="text-[11px] text-[var(--muted)]">
                  Si grabaste en Garmin, COROS o Watchletic, sube el archivo .FIT para confirmar cargas sin
                  dañar tus algoritmos.
                </p>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <p className="text-[11px] font-medium text-[var(--accent)]">
                    Leído: {importPreview.duration_min ? `${importPreview.duration_min} min · ` : ''}
                    {importPreview.avg_hr ? `♥ ${importPreview.avg_hr} bpm medio · ` : ''}
                    {importPreview.laps} bloques
                  </p>
                  <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {importPreview.matched_exercises.map((ex) => {
                      const val = importEdits[ex.ex_id] ?? { kg: ex.kg, reps: ex.reps };
                      return (
                        <div
                          key={ex.ex_id}
                          className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5"
                        >
                          <p className="truncate text-xs font-semibold text-[var(--text)]">{ex.name}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <NumberStepper
                              label="Peso"
                              value={val.kg}
                              step={2.5}
                              unit="kg"
                              onChange={(kg) =>
                                setImportEdits((prev) => ({ ...prev, [ex.ex_id]: { ...val, kg } }))
                              }
                            />
                            <NumberStepper
                              label="Reps"
                              value={val.reps}
                              step={1}
                              min={1}
                              max={100}
                              onChange={(reps) =>
                                setImportEdits((prev) => ({ ...prev, [ex.ex_id]: { ...val, reps } }))
                              }
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <Button full size="sm" loading={busy} onClick={() => void confirmFitImport()}>
                    Confirmar y actualizar mi progreso
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
