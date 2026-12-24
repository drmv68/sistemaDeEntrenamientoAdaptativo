'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/ui/hooks/useApi';
import { poseFor } from '@/lib/poseLibrary';
import { PoseGuide } from './PoseGuide';
import { useAccount } from '@/ui/Account';
import { demoFor } from '@/lib/exerciseDemo';

type Props = { name: string; query?: string; tip: string };

export default function Demo(props: Props) {
  const {sex} = useAccount();
  const guide = poseFor(props.query) ?? poseFor(props.name);
  if (guide && (sex === 'F' || !demoFor(props.query))) return <div className="pb-3"><PoseGuide guide={guide}/></div>;
  return <Media {...props}/>;
}

function Media({name,query,tip}:Props) {
  const fallback = demoFor(query);
  const [animate, play] = useState(false);
  const [loaded, ready] = useState(false);
  const [failed, fail] = useState(false);
  const [missing, hide] = useState(false);
  const [still, setStill] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const path = query && !still && (!fallback || fallback.variant || animate) ? '/api/proxy/media?v=3&q=' + encodeURIComponent(query) : null;
  const gif = !failed && path;
  const loading = !!gif && !loaded;
  const src = gif || (!missing && fallback?.url);
  useEffect(() => {
    if (!gif || loaded) return;
    const timeout = setTimeout(() => fail(true), 6000);
    return () => clearTimeout(timeout);
  }, [gif, loaded]);
  const { data: guide } = useApi<{ url: string }>(
    !src && !loading && query ? '/api/proxy/wger?q=' + encodeURIComponent(query) : null,
    { revalidateOnFocus: false },
  );
  return (
    <div className="space-y-2 pb-2 text-sm">
      <p>{tip}</p>
      {src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            key={src}
            referrerPolicy="no-referrer"
            alt={name + (gif ? ' en movimiento' : ' · inicio y final del movimiento')}
            className="w-full h-44 rounded-xl object-contain bg-white"
            onLoad={() => {
              if (gif) ready(true);
            }}
            onError={() => { if(gif) fail(true); else {hide(true); play(true);} }}
          />
          {fallback && !fallback.variant && !animate && !still && (
            <button type="button" className="min-h-11 text-[var(--accent)] underline" onClick={()=>play(true)}>
              Ver en movimiento
            </button>
          )}
          {failed && <p className="text-xs">No encontramos una animación para esta variante.</p>}
          {gif ? (
            <button type="button" className="text-xs underline min-h-10" onClick={() => setStill(true)}>
              Detener animación
            </button>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              {fallback?.variant ?? 'Inicio y final'} · Free Exercise DB
            </p>
          )}
        </>
      ) : loading ? (
        <p role="status">Buscando demostración…</p>
      ) : guide?.url ? (
        <a className="underline" href={guide.url} target="_blank" rel="noreferrer">
          Ver ejercicio en wger ↗
        </a>
      ) : (
        <p className="text-xs text-[var(--muted)]">Sin demostración disponible para esta variante.</p>
      )}
    </div>
  );
}
