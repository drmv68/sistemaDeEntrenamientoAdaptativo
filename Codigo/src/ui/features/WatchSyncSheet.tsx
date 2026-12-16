'use client';
import { Check, Copy, Download, HeartPulse, Radio, Upload, Watch } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { buildIntervalsText } from '@/engines/FitWorkoutEngine';
import { bleHeartRateSupported, linkHistory } from '@/lib/watchBridge';
import type { SetLog, WatchImportSummary, WatchPrefs, WatchSessionSnapshot } from '@/types/contracts';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { Button } from '@/ui/primitives/Button';
import { isStrength } from '@/engines/units';
import { WatchActiveCard } from './WatchActiveCard';

export interface WatchSyncSheetProps {
  prefs: WatchPrefs;
  onPrefs: (prefs: WatchPrefs) => void;
  open: boolean;
  snapshot: WatchSessionSnapshot;
  bpm: number | null;
  account: string;
  transportLabel: string;
  onPushNow: () => Promise<'native' | 'local'>;
  onConnectBle: () => Promise<{ deviceName: string }>;
  onWarmupState: (state: 'done' | 'skipped') => void;
  onLogSet: (exId: string, set: SetLog) => void;
  onUndoSet: (set: SetLog) => void;
  onSwap: (origExId: string, toExId: string) => void;
  onImported: () => void;
  onClose: () => void;
}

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
  prefs,
  onPrefs,
  snapshot,
  bpm,
  account,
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
  const canExport =
    snapshot.editable && !snapshot.closed && snapshot.exercises.some((e) => e.done.length < e.target_sets);
  const intervalsText = buildIntervalsText(snapshot);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bleBusy, setBleBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [importPreview, setImportPreview] = useState<WatchImportSummary | null>(null);
  const [importEdits, setImportEdits] = useState<Record<string, string>>({});
  const fileData = useRef('');
  const fileRef = useRef<HTMLInputElement>(null);

  const updatePrefs = async (next: WatchPrefs) => {
    setBusy(true);
    setMsg('');
    setError('');
    if (!next.auto_sync) onPrefs(next);
    const res = await api<{ prefs: WatchPrefs }>('/api/watch', {
      method: 'POST',
      body: JSON.stringify({ action: 'prefs', prefs: next }),
    });
    setBusy(false);
    if (!res.ok) {
      onPrefs(prefs);
      setError(res.error.message);
      return;
    }
    onPrefs(res.data.prefs);
    setMsg('Preferencia guardada.');
  };

  const pushNow = async () => {
    setBusy(true);
    setMsg('');
    setError('');
    try {
      const mode = await onPushNow();
      setMsg(
        mode === 'native'
          ? 'Tarjeta enviada al enlace. El reloj la recibirá al conectarse.'
          : 'Sin enlace nativo. Puedes usar esta tarjeta o exportar el archivo.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revisa la conexión.');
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
      setImportPreview(null);
      if (file.size > 1875000) {
        setError('El archivo supera 1,8 MB.');
        return;
      }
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
      fileData.current = toBase64(buf);
      setImportEdits({});
    } finally {
      setBusy(false);
    }
  };

  const confirmFitImport = async () => {
    if (!importPreview) return;
    setBusy(true);
    setError('');
    try {
      const selections = Object.entries(importEdits)
        .filter(([, v]) => v)
        .map(([id, ex_id]) => ({ id, ex_id }));
      const res = await api<{ ok: true }>('/api/watch', {
        method: 'POST',
        body: JSON.stringify({
          action: 'import_confirm',
          date: snapshot.date,
          day_key: snapshot.day_key,
          selections,
          run_id: snapshot.run_id,
          bytes_base64: fileData.current,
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
            key={snapshot.exercises.map((e) => e.ex_id).join('|')}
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
                  disabled={busy}
                  onClick={() => void updatePrefs({ ...prefs, auto_sync: !prefs.auto_sync })}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                    prefs.auto_sync
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--card)] text-[var(--muted)]'
                  }`}
                >
                  Sincronización: {prefs.auto_sync ? 'Activo' : 'Manual'}
                </button>
              </div>

              <p className="text-xs text-[var(--muted)]">
                {transportLabel} · El enlace se detecta al abrir la aplicación compañera.
              </p>
            </div>

            {linkHistory(account).length > 0 && (
              <details className="text-xs text-[var(--muted)]">
                <summary className="cursor-pointer">Últimas conexiones en este móvil</summary>
                {linkHistory(account).map((d) => (
                  <p key={d.id}>
                    {d.name} · {new Date(d.time).toLocaleString('es-CO')}
                  </p>
                ))}
              </details>
            )}
            {/* Acciones de 1 toque */}
            <div className="space-y-2">
              <Button full size="sm" variant="soft" loading={busy} onClick={() => void pushNow()}>
                <Radio size={14} /> Sincronizar tarjeta con el reloj ahora
              </Button>

              {canExport && (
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
              )}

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
                    {!importPreview.measurements.length && (
                      <p className="text-xs">
                        Sin series con peso y repeticiones medidos. El pulso por sí solo no actualiza tu
                        fuerza.
                      </p>
                    )}
                    {importPreview.measurements.map((m) => (
                      <label key={m.id} className="block text-xs">
                        {new Date(m.done_at).toLocaleTimeString('es-CO', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'America/Bogota',
                        })}{' '}
                        · {m.kg} kg × {m.reps}
                        <select
                          className="block w-full bg-[var(--card)] p-2"
                          value={importEdits[m.id] ?? ''}
                          onChange={(ev) => setImportEdits({ ...importEdits, [m.id]: ev.target.value })}
                        >
                          <option value="">Omitir esta serie</option>
                          {snapshot.exercises
                            .filter((x) => isStrength(x.ex_id))
                            .map((x) => (
                              <option key={x.ex_id} value={x.ex_id}>
                                {x.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <Button
                    full
                    size="sm"
                    disabled={busy || !Object.values(importEdits).some(Boolean) || snapshot.closed}
                    loading={busy}
                    onClick={() => void confirmFitImport()}
                  >
                    Confirmar series elegidas · revisar antes de terminar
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
