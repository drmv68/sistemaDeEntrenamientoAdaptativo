'use client';
import { useState } from 'react';
import { Watch, Check, Copy } from 'lucide-react';
import { api } from '@/lib/apiClient';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import Link from 'next/link';

const path = '/api/watch/devices';
const names = { apple_watch: 'Apple Watch', other: 'Otro reloj' };
type Device = { id: string; watch_type: keyof typeof names; last_used_at: string | null; created_at: string };
type Creation = { token: string; device: Device };

export default function Reloj() {
  const { data, error, loading, mutate, refetch } = useApi<Device[]>(path);
  const [type, choose] = useState<Device['watch_type']>('apple_watch');
  const [created, show] = useState<Creation>();
  const [busy, wait] = useState(false);
  const [message, notify] = useState('');
  const [copied, mark] = useState<'token' | 'url'>();
  const baseUrl = typeof window === 'undefined' ? '' : window.location.origin + '/api/watch';
  async function copy(kind: 'token' | 'url', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('');
      mark(kind);
    } catch {
      notify('Mantén pulsado el texto para copiarlo.');
    }
  }
  async function generate() {
    wait(true);
    notify('');
    mark(undefined);
    const res = await api<Creation>(path, { method: 'POST', body: JSON.stringify({ type }) });
    wait(false);
    if (!res.ok) return notify('No se pudo generar el código. Actualiza la lista antes de repetir.');
    show(res.data);
    mutate((prev) => [res.data.device, ...(prev ?? [])]);
  }
  async function revoke(id: string) {
    if (!window.confirm('¿Desvincular este reloj? Su código dejará de funcionar.')) return;
    wait(true);
    notify('');
    const res = await api(path, { method: 'DELETE', body: JSON.stringify({ id }) });
    wait(false);
    if (!res.ok) return notify('No se pudo desvincular. Vuelve a intentarlo.');
    if (created?.device.id === id) show(undefined);
    mutate((prev) => prev?.filter((d) => d.id !== id) ?? []);
  }
  return (
    <main className="space-y-4 pt-3">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Watch size={21} className="text-[var(--accent)]" />
          Mi reloj
        </h1>
        <Link className="text-sm text-[var(--accent)]" href="/hoy">
          Volver a Hoy
        </Link>
      </div>
      <p className="text-sm text-[var(--muted)]">
        Vincula el reloj una vez y confirma las series desde tu muñeca.
      </p>
      {loading && !data ? <Skeleton className="h-28" /> : null}
      {error && (
        <Button variant="ghost" onClick={() => void refetch()}>
          Reintentar conexión
        </Button>
      )}
      {created && (
        <Card elevated className="space-y-3">
          <p className="text-sm">Guarda este código en tus Atajos. Solo se muestra ahora.</p>
          <code className="block select-all break-all rounded-xl bg-[var(--surface)] p-3 text-sm">
            {created.token}
          </code>
          <div className="flex gap-2">
            <Button onClick={() => void copy('token', created.token)}>
              {copied === 'token' ? <Check size={16} /> : <Copy size={16} />}{' '}
              {copied === 'token' ? 'Copiado' : 'Copiar código'}
            </Button>
            <Button variant="ghost" onClick={() => show(undefined)}>
              Ocultar
            </Button>
          </div>
        </Card>
      )}
      {Boolean(data?.length) && (
        <Card className="space-y-2">
          <p className="text-xs text-[var(--muted)]">URL base de la API</p>
          <code className="block break-all select-all text-sm">{baseUrl}</code>
          <Button variant="soft" size="sm" onClick={() => void copy('url', baseUrl)}>
            {copied === 'url' ? <Check size={15} /> : <Copy size={15} />}
            {copied === 'url' ? 'URL copiada' : 'Copiar URL'}
          </Button>
        </Card>
      )}
      {data?.map((d) => (
        <Card key={d.id} className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-medium">{names[d.watch_type]}</h2>
            <p className="text-xs text-[var(--muted)]">
              {d.last_used_at
                ? 'Última conexión · ' + new Date(d.last_used_at).toLocaleString('es-CO')
                : 'Esperando primer uso'}
            </p>
          </div>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void revoke(d.id)}>
            Revocar
          </Button>
        </Card>
      ))}
      {data && !data.length && !created && (
        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['apple_watch', 'other'] as const).map((key) => (
              <Button
                key={key}
                aria-pressed={key === type}
                variant={key === type ? 'soft' : 'ghost'}
                onClick={() => choose(key)}
              >
                {key === type && <Check size={14} />}
                {names[key]}
              </Button>
            ))}
          </div>
          <Button full loading={busy} onClick={() => void generate()}>
            Generar código
          </Button>
        </Card>
      )}
      <p role="status" className="text-sm text-[var(--muted)]">
        {message}
      </p>
    </main>
  );
}
