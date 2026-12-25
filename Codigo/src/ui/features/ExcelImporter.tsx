'use client';
import { useState, type ChangeEvent } from 'react';
import { COPY } from '@/config/copy';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export interface ExcelImporterProps {
  onImported: () => void;
}

interface TemplateInfo {
  sheets: { name: string; columns: string[] }[];
}

export function ExcelImporter({ onImported }: ExcelImporterProps) {
  const [open, setOpen] = useState(false);
  const [spec, setSpec] = useState<TemplateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string; warnings?: string[] } | null>(null);

  const sync = async () => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('sync', 'true');
      const res = await fetch('/api/plans', { method: 'POST', body: form });
      if (!res.ok) throw Error();
      setStatus({ ok: true, text: 'Versiones del despliegue revisadas. Los planes activos se conservan.' });
      onImported();
    } catch {
      setStatus({ ok: false, text: 'No se pudo actualizar el banco.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleOpen = async () => {
    const next = !open;
    setOpen(next);
    if (next && !spec) {
      try {
        const res = await fetch('/api/plans?template=info');
        const json = (await res.json()) as { ok: boolean; data?: TemplateInfo };
        if (json.ok && json.data) setSpec(json.data);
      } catch {
        // Silencioso en modo offline
      }
    }
  };

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/plans', { method: 'POST', body: form });
      const json = (await res.json()) as {
        ok: boolean;
        data?: { plan_id: string; warnings: string[] };
        error?: { message: string };
      };
      if (!json.ok) {
        setStatus({ ok: false, text: json.error?.message ?? COPY.errors.generic });
        return;
      }
      setStatus({
        ok: true,
        text: `Plan "${json.data?.plan_id}" guardado para todos.`,
        warnings: json.data?.warnings,
      });
      onImported();
    } catch {
      setStatus({ ok: false, text: COPY.errors.generic });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  if (!open) {
    return (
      <Button full variant="ghost" onClick={toggleOpen}>
        + {COPY.plans.import}
      </Button>
    );
  }

  return (
    <Card elevated id="importar" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--text)]">{COPY.plans.import}</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-[var(--muted)] cursor-pointer"
        >
          Cerrar
        </button>
      </div>

      {spec && (
        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3 text-xs text-[var(--muted)]">
          <p className="font-medium text-[var(--text)]">Tu Excel debe tener estas 3 hojas:</p>
          <p>
            Para hacer opcional un turno (ej. jueves tarde), añade en META la clave{' '}
            <code>turnos_opcionales</code> con valor <code>jue_pm</code> o escribe <code>4:jue_pm?</code> en
            horario. En RUTINA usa <code>jue_pm</code> sin el signo.
          </p>
          <p>Para casa usa <code>tipo_carga</code> con valor <code>corporal</code> en META.
            Deja vacíos los kilos. Escribe la cantidad en reps_min y reps_max, incluso si la unidad es s, min o m.
            Puedes marcar el sábado opcional con <code>6:sab_am?</code>.</p>
          <details><summary className="cursor-pointer py-2 text-[var(--accent)]">Ver columnas de cada hoja</summary>
          {spec.sheets.map((s) => (
            <div key={s.name} className="space-y-0.5">
              <p className="font-semibold text-[var(--accent)]">{s.name}</p>
              <p className="text-[11px] text-[var(--muted)] break-words">{s.columns.join(' · ')}</p>
            </div>
          ))}
          </details>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <a
          href="/api/plans?template=download"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hi)]"
        >
          {COPY.plans.template} (.xlsx)
        </a>

        <a href="/api/plans?template=casa" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] text-xs font-medium text-[var(--accent)]">
          Plantilla de peso corporal (.xlsx)
        </a>
        <Button variant="ghost" disabled={busy} onClick={sync}>
          Revisar Excel del despliegue
        </Button>
        <label className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-text)]">
          <span>{busy ? 'Validando...' : 'Subir archivo Excel'}</span>
          <input type="file" accept=".xlsx,.xls" disabled={busy} onChange={handleFile} className="hidden" />
        </label>
      </div>

      {status && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            status.ok
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger)]'
          }`}
        >
          <p className="whitespace-pre-line break-words">{status.text}</p>
          {status.warnings && status.warnings.length > 0 && (
            <ul className="mt-1 list-disc pl-4 text-[var(--gold)]">
              {status.warnings.slice(0, 4).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
