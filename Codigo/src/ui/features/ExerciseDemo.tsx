'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Expand } from 'lucide-react';
import { useApi } from '@/ui/hooks/useApi';
import { useAccount } from '@/ui/Account';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { guideSteps } from '@/lib/guideSteps';
import { guideVisual } from '@/lib/guideVisual';
import { Frame } from './PoseGuide';
import { MovementSketch } from './MovementSketch';
import type { GuideProps } from './ExerciseGuide';

const versions: Record<string,string> = JSON.parse(process.env.NEXT_PUBLIC_GUIDE_VERSIONS || '{}');
function versioned(path:string) {
  return versions[path] ? path + '?v=' + versions[path] : path;
}

function Gallery({ name, frames, caption }: { name: string; frames: ReactNode[]; caption: string }) {
  const [large, enlarge] = useState(false);
  const [position, setPosition] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const pair = frames.length === 2;
  return (
    <figure>
      <button
        type="button"
        onClick={() => {
          setPosition(0);
          enlarge(true);
        }}
        aria-label={'Ampliar ' + name}
        aria-haspopup="dialog"
        className="block w-full cursor-zoom-in"
      >
        <span className="grid w-full grid-flow-col auto-cols-fr items-center overflow-hidden rounded-2xl bg-[var(--guide-stage)]">
          {frames.map((frame, i) => (
            <span className="block min-w-0" key={i}>
              {frame}
            </span>
          ))}
        </span>
        <span className="mt-1.5 flex items-center justify-between gap-2 text-left text-xs text-[var(--muted)]">
          {caption}
          <span className="inline-flex shrink-0 items-center gap-1 text-[var(--accent)]">
            <Expand aria-hidden="true" size={14} /> Ampliar
          </span>
        </span>
      </button>
      <BottomSheet open={large} onClose={() => enlarge(false)} title={name}>
        <div
          ref={track}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-2xl bg-[var(--guide-stage)] [scrollbar-width:none]"
          onScroll={(e) => {
            const el = e.currentTarget;
            setPosition(el.scrollLeft > el.clientWidth / 2 ? 1 : 0);
          }}
        >
          {frames.map((frame, i) => (
            <div key={i} className="grid w-full shrink-0 snap-center grid-cols-1 place-items-center">
              {frame}
            </div>
          ))}
        </div>
        {pair && (
          <div className="mt-2 flex gap-2">
            {['Inicio', 'Movimiento'].map((label, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={position === i}
                className="min-h-11 flex-1 rounded-full bg-[var(--surface)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:text-[var(--accent)]"
                onClick={() => {
                  const el = track.current;
                  if (el)
                    el.scrollTo({
                      left: i * el.clientWidth,
                      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                        ? 'instant'
                        : 'smooth',
                    });
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </BottomSheet>
    </figure>
  );
}

function Visual({ id = '', home, query, name }: GuideProps) {
  const { sex } = useAccount();
  const [failed, fail] = useState(false);
  const { sketch, art, pose, photo } = guideVisual(id, !!home, query);
  if (sketch)
    return (
      <Gallery
        name={name}
        caption={sketch.length === 2 ? 'Inicio → movimiento' : 'Postura'}
        frames={sketch.map((frame, i) => (
          <MovementSketch key={i} frame={frame} />
        ))}
      />
    );
  if (art && !failed) {
    const pair = art.label !== 'Postura';
    // Márgenes laterales comprobados en las láminas panorámicas.
    const zoom =
      art.url === '/guias/glute-bridge.svg'
        ? 1.65
        : /^\/guias\/(single-leg-glute-bridge|dumbbell-pullover|push-up|side-lying-leg-raise|dead-bug|knee-push-up)\.svg$/.test(
              art.url,
            )
          ? 1.3
          : 1;
    return (
      <Gallery
        name={name}
        caption={art.label + ' · Ilustración orientativa'}
        frames={(pair ? [0, 1] : [0]).map((i) => (
          <span key={i} className="block w-full overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={versioned(art.url)}
              alt={name + ' · ' + (pair ? (i ? 'Movimiento' : 'Inicio') : 'Postura')}
              onError={() => fail(true)}
              className={pair ? 'max-w-none' : 'mx-auto max-h-[52dvh] w-full object-contain'}
              style={
                pair
                  ? { width: 200 * zoom + '%', marginLeft: 50 * (1 - zoom) - 100 * i * zoom + '%' }
                  : undefined
              }
            />
          </span>
        ))}
      />
    );
  }
  if (pose)
    return (
      <Gallery
        name={name}
        caption="Inicio → movimiento"
        frames={[pose.start, pose.end].map((points, i) => (
          <Frame key={i} points={points} female={sex === 'F'} guide={pose} />
        ))}
      />
    );
  if (!query) return null;
  return <Media name={name} query={query} photo={photo ? versioned(photo.url) : undefined} />;
}

export default function Demo(props: GuideProps) {
  const { purpose, steps, feel, material } = guideSteps(props.id ?? '', props.home, props.chip);
  const search =
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent([props.name, material, 'técnica ejercicio paso a paso'].filter(Boolean).join(' '));
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <div className="border-t border-[var(--border)] pt-3">
        {purpose && <p className="text-[var(--text-soft)]">{purpose}</p>}
        {material && !props.home?.material && <p className="mt-1 text-xs text-[var(--muted)]">{material}</p>}
      </div>
      <h4 className="font-semibold">Recorrido y movimiento</h4>
      <Visual {...props} />
      {steps ? (
        <ol className="space-y-3">
          {steps.map((line, i) => (
            <li key={i} className="flex gap-2.5">
              <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)]"
              >
                {i + 1}
              </span>
              <div>
                <strong className="font-semibold">{['Prepárate', 'Muévete', 'Regresa'][i]}</strong>
                <p className="text-[var(--text-soft)]">{line}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p>{props.tip}</p>
      )}
      {feel && (
        <div className="rounded-2xl bg-[var(--surface)] px-3 py-2">
          <strong className="font-semibold">¿Dónde debería sentirlo?</strong>
          <p className="text-[var(--text-soft)]">{feel}</p>
        </div>
      )}
      <a
        className="inline-flex min-h-11 items-center text-xs font-medium text-[var(--accent)] underline underline-offset-4"
        href={search}
        target="_blank"
        rel="noreferrer"
      >
        Buscar demostración en YouTube ↗
      </a>
    </div>
  );
}

function Media({ name, query, photo }: { name: string; query: string; photo?: string }) {
  const [animate, play] = useState(false);
  const [still, stop] = useState(
    () => typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [broken, hide] = useState(false);
  const [loaded, ready] = useState(false);
  const gif = !still && (!photo || broken || animate);
  const src = gif ? '/api/proxy/media?v=3&q=' + encodeURIComponent(query) : !broken && photo;
  useEffect(() => {
    if (!gif || loaded) return;
    const timer = setTimeout(() => stop(true), 6000);
    return () => clearTimeout(timer);
  }, [gif, loaded]);
  const { data: guide } = useApi<{ url: string }>(
    !src ? '/api/proxy/wger?q=' + encodeURIComponent(query) : null,
    { revalidateOnFocus: false },
  );
  if (!src)
    return guide?.url ? (
      <a className="underline" href={guide.url} target="_blank" rel="noreferrer">
        Ver ejercicio en wger ↗
      </a>
    ) : null;
  return (
    <>
      <Gallery
        key={src}
        name={name}
        caption={gif ? 'En movimiento' : 'Free Exercise DB'}
        frames={[
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            referrerPolicy="no-referrer"
            alt={name}
            className="mx-auto w-full max-h-[52dvh] object-contain"
            onLoad={() => {
              if (gif) ready(true);
            }}
            onError={() => (gif ? stop(true) : hide(true))}
          />,
        ]}
      />
      {!still && (
        <button
          className="min-h-11 text-[var(--accent)]"
          type="button"
          onClick={() => (gif ? stop(true) : play(true))}
        >
          {gif ? 'Detener animación' : 'Ver en movimiento'}
        </button>
      )}
    </>
  );
}
