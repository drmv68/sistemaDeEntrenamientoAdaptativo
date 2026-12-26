'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Expand } from 'lucide-react';
import { useApi } from '@/ui/hooks/useApi';
import { useAccount } from '@/ui/Account';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { guideVisual } from '@/lib/guideVisual';
import { Frame } from './PoseGuide';
import { MovementSketch } from './MovementSketch';
import type { GuideProps } from './ExerciseGuide';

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
        className="relative grid w-full cursor-zoom-in grid-flow-col auto-cols-fr items-center overflow-hidden rounded-2xl bg-[var(--guide-stage)]"
      >
        {frames.map((frame, i) => (
          <span className="block min-w-0" key={i}>
            {frame}
          </span>
        ))}
        <span
          aria-hidden="true"
          className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-2 text-white"
        >
          <Expand size={15} />
        </span>
      </button>
      <figcaption className="mt-1 text-xs text-[var(--muted)]">{caption}</figcaption>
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
            <div key={i} className="grid w-full shrink-0 snap-center place-items-center">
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
    return (
      <Gallery
        name={name}
        caption={art.label + ' · Ilustración orientativa'}
        frames={(pair ? [0, 1] : [0]).map((i) => (
          <span key={i} className="block w-full overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={art.url}
              alt={name + ' · ' + (pair ? (i ? 'Movimiento' : 'Inicio') : 'Postura')}
              onError={() => fail(true)}
              className={
                pair
                  ? 'w-[200%] max-w-none ' + (i ? '-translate-x-1/2' : '')
                  : 'mx-auto max-h-[52dvh] w-full object-contain'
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
  return <Media name={name} query={query} photo={photo?.url} />;
}

export default function Demo(props: GuideProps) {
  const search =
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(props.name + ' técnica ejercicio paso a paso');
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <Visual {...props} />
      <p>{props.tip}</p>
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
