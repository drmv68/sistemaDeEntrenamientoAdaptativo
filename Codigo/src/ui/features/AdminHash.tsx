'use client';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/apiClient';
import { useAccount } from '@/ui/Account';

export function AdminHash() {
  const { admin } = useAccount();
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState('');
  const [notice, setNotice] = useState('');
  if (!admin) return null;
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const value = (form.elements.namedItem('secret') as HTMLInputElement).value;
    form.reset();
    setHash('');
    setNotice('');
    if (value.length < 12 || new TextEncoder().encode(value).length > 72) {
      setNotice('Usa 12 caracteres o más y hasta 72 bytes.');
      return;
    }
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
      setNotice('No se pudo generar el hash. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          setHash('');
          setNotice('');
          e.currentTarget.querySelector('form')?.reset();
        }
      }}
    >
      <summary className="cursor-pointer font-medium">Generar hash bcrypt</summary>
      <p className="my-3 text-xs text-zinc-400">
        Solo administración · La clave se procesa en este dispositivo. Copia el resultado en pass_hash al
        crear la cuenta en Supabase.
      </p>
      <form className="space-y-3" autoComplete="off" onSubmit={generate}>
        <input
          type="password"
          className="w-full rounded-xl bg-white/5 p-3 text-base"
          required
          autoComplete="off"
          aria-label="Clave inicial"
          name="secret"
          placeholder="Clave inicial · mínimo 12 caracteres"
          disabled={busy}
        />
        <button className="min-h-11 rounded-xl bg-emerald-400 px-4 text-black" disabled={busy}>
          {busy ? 'Generando…' : 'Generar hash'}
        </button>
      </form>
      {hash && (
        <>
          <textarea
            aria-label="Hash bcrypt"
            className="mt-3 w-full break-all rounded-lg bg-black p-2 font-mono text-xs"
            readOnly
            value={hash}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            className="min-h-11 text-emerald-300"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(hash);
                setNotice('Hash copiado.');
              } catch {
                setNotice('Selecciona y copia el resultado.');
              }
            }}
          >
            Copiar hash
          </button>
        </>
      )}
      <p role="status" className="text-xs">
        {notice}
      </p>
    </details>
  );
}
