'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/ui/hooks/useApi';
import { demoFor } from '@/lib/exerciseDemo';

type Props = { name: string; query?: string; tip: string };

function Demo({ name, query, tip }: Props) {
  const [loaded, ready] = useState(false);
  const [failed, fail] = useState(false);
  const [missing, hide] = useState(false);
  const [still, setStill] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const fallback = demoFor(query);
  const path = query && !still ? '/api/proxy/media?q=' + encodeURIComponent(query) : null;
  const { data, loading } = useApi<{ gifUrl: string }>(path, { revalidateOnFocus: false });
  const gif = !failed && !still && data?.gifUrl;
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
            onError={() => (gif ? fail(true) : hide(true))}
          />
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

export function ExerciseGuide(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => toggle(!open)}
        className="flex items-center gap-2 text-xs font-medium text-[var(--accent)] min-h-11"
      >
        <span aria-hidden="true">{open ? '−' : '▷'}</span> ¿Cómo lo hago?
      </button>
      {open && <Demo key={props.query ?? props.name} {...props} />}
    </div>
  );
}
