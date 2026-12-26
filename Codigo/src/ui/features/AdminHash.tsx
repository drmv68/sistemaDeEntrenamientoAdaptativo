'use client';
import { Check, Copy, KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { COPY } from '@/config/copy';
import { newPasswordError } from '@/lib/passwordPolicy';
import { api } from '@/lib/apiClient';
import { useAccount } from '@/ui/Account';
import { Button } from '@/ui/primitives/Button';

export function AdminHash() {
  const { admin } = useAccount();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState('');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');

  if (!admin) return null;

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const value = (form.elements.namedItem('secret') as HTMLInputElement).value;
    setHash('');
    setCopied(false);
    setNotice('');
    const error = newPasswordError(value);
    if (error) {
      setNotice(error);
      return;
    }
    form.reset();
    setBusy(true);
    try {
      const res = await api<{ salt: string }>('/api/admin/bcrypt', { method: 'POST' });
      if (!res.ok) {
        setNotice(res.error.message);
        return;
      }
      const bcrypt = await import('bcryptjs');
      setHash(await bcrypt.hash(value, res.data.salt));
    } catch {
      setNotice('No se pudo crear la clave protegida. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-sm">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => {
            if (v) {
              setHash('');
              setNotice('');
              setCopied(false);
            }
            return !v;
          });
        }}
        className="flex w-full items-center justify-between gap-2 text-left font-medium text-[var(--text)] cursor-pointer"
      >
        <span className="flex items-center gap-2 text-xs font-semibold">
          <KeyRound size={15} className="text-[var(--accent)]" aria-hidden="true" />
          {COPY.admin.passwordTitle}
        </span>
        <span className="text-[11px] text-[var(--muted)]">{open ? 'Ocultar' : 'Abrir'}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs leading-relaxed text-[var(--muted)]">{COPY.admin.passwordLead}</p>
          <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[var(--muted)]">
            <li>Escribe la contraseña que usará el nuevo miembro.</li>
            <li>Presiona el botón para convertirla en un código seguro.</li>
            <li>Copia ese código y pégalo en la columna de clave en Supabase.</li>
          </ol>

          <form className="space-y-2.5" autoComplete="off" onSubmit={generate}>
            <input
              type="password"
              className="w-full min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
              required
              autoComplete="off"
              aria-label="Contraseña del nuevo miembro"
              name="secret"
              placeholder={COPY.admin.passwordPlaceholder}
              disabled={busy}
            />
            <Button type="submit" full size="sm" loading={busy}>
              {busy ? 'Protegiendo…' : COPY.admin.passwordCta}
            </Button>
          </form>

          {hash && (
            <div className="space-y-2 rounded-xl border border-[var(--accent-border)] bg-[var(--card)] p-2.5">
              <textarea
                aria-label="Código protegido para Supabase"
                className="w-full break-all rounded-lg bg-[var(--surface-inset)] p-2 font-mono text-[11px] text-[var(--text)]"
                rows={2}
                readOnly
                value={hash}
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button
                type="button"
                variant="soft"
                size="sm"
                full
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(hash);
                    setCopied(true);
                    setNotice(COPY.admin.passwordCopied);
                  } catch {
                    setNotice('Selecciona el texto de arriba y cópialo manualmente.');
                  }
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copiado' : COPY.admin.passwordCopy}
              </Button>
            </div>
          )}

          {notice && (
            <p role="status" className="text-xs text-[var(--accent)]">
              {notice}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
