'use client';
import { useState, useSyncExternalStore } from 'react';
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
type CopyKind = 'token' | 'url' | 'phone';

const installUrl = process.env.NEXT_PUBLIC_APPLE_SHORTCUT_URL?.trim();
const canInstall = installUrl && /^https:\/\/(?:www\.)?icloud\.com\/shortcuts\/[a-z0-9]+(?:[/?#].*)?$/i.test(installUrl);
const subscribe = () => () => {};
function platform() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : 'other';
}
function openShortcut(token: string) {
  window.location.assign('shortcuts://run-shortcut?name=GYM&input=text&text=' + encodeURIComponent('LINK:' + token));
}

export default function Reloj() {
  const { data, error, loading, mutate, refetch } = useApi<Device[]>(path);
  const client = useSyncExternalStore<string>(subscribe, platform, () => 'loading');
  const [type, choose] = useState<Device['watch_type']>('apple_watch');
  const [created, show] = useState<Creation>();
  const [busy, wait] = useState(false);
  const [message, notify] = useState('');
  const [copied, mark] = useState<CopyKind>();
  const origin = client === 'loading' ? '' : window.location.origin;
  const apple = type === 'apple_watch';
  const pending = created && data?.some(d=>d.id===created.device.id && !d.last_used_at) ? created : undefined;

  async function copy(kind: CopyKind, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('');
      mark(kind);
    } catch {
      notify('Mantén pulsado el texto para copiarlo.');
    }
  }
  async function generate(automatic: boolean) {
    if (busy) return;
    wait(true);
    notify('');
    mark(undefined);
    const res = await api<Creation>(path, { method: 'POST', body: JSON.stringify({ type }) });
    wait(false);
    if (!res.ok) {
      notify('No se pudo confirmar la vinculación. Revisa el estado antes de repetir.');
      void refetch();
      return;
    }
    show(res.data);
    mutate((prev) => [res.data.device, ...(prev ?? []).filter(d=>d.id!==res.data.device.id)]);
    if (automatic) openShortcut(res.data.token);
    else await copy('token',res.data.token);
  }
  async function revoke(device: Device, change: boolean) {
    if (!window.confirm(change ? '¿Desvincular el reloj actual y elegir otro?' : '¿Desvincular este reloj? Su clave dejará de funcionar.')) return;
    wait(true);
    notify('');
    const res = await api(path, { method: 'DELETE', body: JSON.stringify({ id: device.id }) });
    wait(false);
    if (!res.ok) return notify('No se pudo desvincular. Vuelve a intentarlo.');
    if (created?.device.id === device.id) show(undefined);
    mark(undefined);
    if (change) choose(device.watch_type);
    mutate((prev) => prev?.filter((d) => d.id !== device.id) ?? []);
  }
  function copyLink(kind: 'phone' | 'url') {
    const value=origin + (kind==='phone'?'/reloj':'/api/watch');
    return <div className="space-y-2">
      <code className="block select-all break-all text-xs">{value}</code>
      <Button variant="soft" size="sm" onClick={()=>void copy(kind,value)}>
        {copied===kind?<Check size={15}/>:<Copy size={15}/>}
        {copied===kind?'Copiado':kind==='phone'?'Copiar enlace':'Copiar URL base'}
      </Button>
    </div>;
  }

  return (
    <main className="space-y-4 pt-3">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Watch size={21} className="text-[var(--accent)]" />Mi reloj
        </h1>
        <Link className="text-sm text-[var(--accent)]" href="/hoy">Volver a Hoy</Link>
      </div>
      {(client==='loading' || (loading && !data)) && <Skeleton className="h-28"/>}
      {error && <Button variant="ghost" onClick={()=>void refetch()}>Reintentar conexión</Button>}
      {client!=='loading' && data && !data.length && !error && (
        <Card className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['apple_watch', 'other'] as const).map((key) => (
              <Button key={key} aria-pressed={key===type} disabled={busy}
                variant={key===type?'soft':'ghost'} onClick={()=>choose(key)}>
                {key===type && <Check size={14}/>}{names[key]}
              </Button>
            ))}
          </div>
          {apple && client==='ios' && (
            <div className="space-y-2">
              <Button full variant="soft" disabled={!canInstall || busy}
                onClick={()=>{if(canInstall && installUrl) window.location.assign(installUrl);}}>
                1. Instalar botón GYM
              </Button>
              {!canInstall && <p className="text-xs text-[var(--muted)]">Enlace del Atajo pendiente de configurar</p>}
              <Button full loading={busy} onClick={()=>void generate(true)}>2. Vincular automáticamente</Button>
              <p className="text-xs text-[var(--muted)]">Vincula solo si ya instalaste tu atajo de confianza llamado GYM.</p>
            </div>
          )}
          {apple && client==='other' && (
            <div className="space-y-3 text-sm">
              <p>Abre este enlace en tu iPhone para vincular el Apple Watch.</p>
              {copyLink('phone')}
            </div>
          )}
          <Button full variant={apple?'ghost':'primary'} size={apple?'sm':'md'}
            disabled={busy} onClick={()=>void generate(false)}>Copiar clave manualmente</Button>
        </Card>
      )}
      {data?.map(d=>(
        <Card key={d.id} className="space-y-3">
          <h2 className="flex items-center gap-2 font-medium">
            {d.last_used_at && <Check size={16} className="text-[var(--accent)]"/>}
            {names[d.watch_type]}{d.last_used_at?' · Vinculado':''}
          </h2>
          <p className="text-xs text-[var(--muted)]">
            {d.last_used_at?'Última conexión · '+new Date(d.last_used_at).toLocaleString('es-CO'):'Esperando el primer uso del reloj'}
          </p>
          {pending?.device.id===d.id && <>
            {client==='ios' && d.watch_type==='apple_watch' &&
              <Button full variant="soft" onClick={()=>openShortcut(pending.token)}>Abrir GYM otra vez</Button>}
            <details className="text-sm">
              <summary className="cursor-pointer py-2">{copied==='token'?'Clave copiada':'Copiar clave manualmente'}</summary>
              <p className="text-xs text-[var(--muted)]">Solo disponible ahora. No compartas esta clave.</p>
              <code className="my-2 block select-all break-all rounded-xl bg-[var(--surface)] p-3">{pending.token}</code>
              <Button size="sm" onClick={()=>void copy('token',pending.token)}>{copied==='token'?'Copiada':'Copiar clave'}</Button>
              <Button size="sm" variant="ghost" onClick={()=>show(undefined)}>Ocultar</Button>
            </details>
          </>}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" disabled={busy} onClick={()=>void revoke(d,true)}>Cambiar reloj</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={()=>void revoke(d,false)}>Desvincular</Button>
          </div>
        </Card>
      ))}
      {Boolean(data?.length) && <details className="text-sm"><summary className="cursor-pointer py-2">URL base de la API</summary>{copyLink('url')}</details>}
      {(data?.length ? data.some(d=>d.watch_type==='apple_watch') : apple) && (
        <details className="text-sm">
          <summary className="cursor-pointer py-2">Activar pulso automático (opcional)</summary>
          <ol className="list-decimal space-y-2 pl-5 text-[var(--text-soft)]">
            <li>En Atajos del iPhone, crea una automatización al finalizar un entreno del Apple Watch.</li>
            <li>Elige ejecutar de inmediato y añade un bloque Texto con <strong>HR</strong>.</li>
            <li>Ejecuta GYM con ese texto como entrada y permite leer la frecuencia cardíaca en Salud.</li>
          </ol>
        </details>
      )}
      <p role="status" className="text-sm text-[var(--muted)]">{message}</p>
    </main>
  );
}
