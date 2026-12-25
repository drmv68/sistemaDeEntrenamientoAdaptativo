'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/ui/hooks/useApi';
import { poseFor } from '@/lib/poseLibrary';
import { PoseGuide } from './PoseGuide';
import { illustrationFor } from '@/lib/illustrations';
import { demoFor } from '@/lib/exerciseDemo';

type Props = { name: string; query?: string; tip: string };

export default function Demo(props: Props) {
  const [failed, fail] = useState(false);
  const guide = poseFor(props.query) ?? (!props.query ? poseFor(props.name) : undefined);
  const art = illustrationFor(props.query ?? guide?.query);
  const search = 'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(props.name + ' técnica ejercicio paso a paso');
  return <div className="space-y-2 text-sm leading-relaxed">
    {art && !failed ? (
      <figure className="space-y-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art.url} alt={props.name + ' · ' + art.label} onError={() => fail(true)}
          className="w-full max-h-64 object-contain rounded-2xl bg-[#0b0b0d]" />
        <figcaption className="text-xs text-[var(--muted)]">{art.label} · Ilustración orientativa</figcaption>
        <p>{props.tip}</p>
      </figure>
    ) : guide ? <><PoseGuide guide={guide}/>{props.tip !== guide.cue && <p>{props.tip}</p>}</>
      : <Media {...props}/>}
    <a className="inline-flex min-h-11 items-center text-xs font-medium text-[var(--accent)] underline underline-offset-4"
      href={search} target="_blank" rel="noreferrer">Buscar en YouTube ↗</a>
  </div>;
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
