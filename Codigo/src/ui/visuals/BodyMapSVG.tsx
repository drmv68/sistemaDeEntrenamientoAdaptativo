'use client';
import * as male from './maleMap';
import * as female from './femaleMap';
import { GymZoneDetail } from './GymZoneDetail';
import { HomeZoneDetail, stages } from './HomeZoneDetail';
import type { HomeZone } from '@/engines/homeActivity';
import { bodyShape, shapePath } from '@/engines/bodyShape';
import { useMemo, useState } from 'react';
import { MUSCLE_LABEL, MUSCLE_VIEW } from '@/config/muscles';
import type { MuscleId, MuscleVolume, Sex } from '@/types/contracts';

export interface BodyMapSVGProps {
  homeZones?: HomeZone[];
  volume: MuscleVolume[];
  weightKg: number;
  heightCm: number | null;
  sex?: Sex;
  defaultView?: 'front' | 'back';
}

export function BodyMapSVG({
  volume,
  homeZones,
  weightKg,
  heightCm,
  sex = 'M',
  defaultView = 'front',
}: BodyMapSVGProps) {
  const shape = useMemo(() => bodyShape(sex, weightKg, heightCm), [sex, weightKg, heightCm]);
  const [view, setView] = useState<'front' | 'back'>(defaultView);
  const [selected, setSelected] = useState<MuscleId | null>(null);

  const byId = useMemo(() => new Map(volume.map((v) => [v.muscle, v])), [volume]);
  // Seleccionar otra zona o cambiar de tono no recalcula los trazados.
  const { shapes, silhouette, contours } = useMemo(() => {
    const map = sex === 'F' ? female : male;
    return {
      shapes: map[view].map((s) => ({ ...s, d: shapePath(s.d, shape) })),
      silhouette: shapePath(map.outline, shape),
      contours: shapePath(map.contours[view], shape),
    };
  }, [shape, sex, view]);

  const viewMuscles = useMemo(() => volume.filter((v) => MUSCLE_VIEW[v.muscle] === view), [volume, view]);
  const active =
    (selected && MUSCLE_VIEW[selected] === view ? byId.get(selected) : null) ??
    viewMuscles.find((v) => v.fractional > 0) ??
    viewMuscles[0];

  const visibleZones = homeZones?.filter((z) => MUSCLE_VIEW[z.muscle] === view);
  const zone =
    visibleZones?.find((z) => z.muscle === selected) ??
    visibleZones?.find((z) => z.sources.length) ??
    visibleZones?.find((z) => z.target) ??
    visibleZones?.[0];

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
          {(['front', 'back'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                view === v
                  ? 'bg-[var(--card)] text-[var(--text)] shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {v === 'front' ? 'Frente' : 'Espalda'}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex justify-center py-1">
        <svg
          viewBox="0 -9 200 292"
          className="h-64 w-52 select-none transition-all duration-300"
          role="img"
          aria-label={`Mapa muscular ${sex === 'F' ? 'femenino' : 'masculino'} ${view === 'front' ? 'frontal' : 'trasero'}`}
        >
          <defs>
            <linearGradient id={`muscleNorm-${sex}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--accent-fill, var(--accent))" />
              <stop offset="100%" stopColor="var(--map-end)" />
            </linearGradient>
            <linearGradient id={`muscleHigh-${sex}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--fire)" />
              <stop offset="100%" stopColor="var(--gold)" />
            </linearGradient>
            <linearGradient id={`bodyBase-${sex}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--secondary)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--accent-fill, var(--accent))" stopOpacity="0.045" />
            </linearGradient>
            <filter id="muscleGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="1.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g transform={`translate(0 137) scale(1 ${shape.height}) translate(0 -137)`}>
            {/* Silueta corporal completa translúcida */}
            <path d={silhouette} fill={`url(#bodyBase-${sex})`} stroke="var(--border-hi)" strokeWidth="1.2" />

            {/* Grupos musculares interactivos con brillo reactivo */}
            {shapes.map((s) => {
              const mv = byId.get(s.id);
              const heat = mv?.heat ?? 0;
              const isHigh = mv?.alert === 'high';
              const home = homeZones?.find((z) => z.muscle === s.id);
              const isSel = (home ? zone : active)?.muscle === s.id;
              const fillUrl = isHigh ? `url(#muscleHigh-${sex})` : `url(#muscleNorm-${sex})`;
              const baseOpacity = 0.14 + heat * 0.86;

              return (
                <path
                  key={s.id}
                  data-muscle={s.id}
                  d={s.d}
                  fill={home ? stages[home.state].color : fillUrl}
                  fillOpacity={home ? (home.state === 'pending' ? 0.44 : 1) : baseOpacity}
                  filter={isSel || (!home && heat >= 0.6) ? 'url(#muscleGlow)' : undefined}
                  stroke={isSel ? 'var(--text)' : 'var(--border-hi)'}
                  strokeWidth={isSel ? 1.6 : 0.75}
                  onClick={() => setSelected(s.id)}
                  className="cursor-pointer transition-all duration-200 hover:brightness-110"
                />
              );
            })}
            {contours && (
              <path
                d={contours}
                pointerEvents="none"
                fill="none"
                stroke="var(--text)"
                strokeOpacity={shape.detail}
                strokeLinecap="round"
                strokeWidth="0.7"
              />
            )}
          </g>
        </svg>
      </div>

      {zone && <HomeZoneDetail zone={zone} />}
      {!homeZones && active && <GymZoneDetail key={active.muscle} zone={active} />}
      <div className="flex flex-wrap gap-1.5">
        {visibleZones
          ? visibleZones.map((z) => (
              <button
                type="button"
                key={z.muscle}
                aria-pressed={zone?.muscle === z.muscle}
                onClick={() => setSelected(z.muscle)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-xs aria-pressed:border-[var(--accent)]"
              >
                <span
                  aria-hidden="true"
                  className="size-2 rounded-full"
                  style={{ background: stages[z.state].color }}
                />
                {MUSCLE_LABEL[z.muscle]}
              </button>
            ))
          : viewMuscles.map((mv) => (
              <button
                key={mv.muscle}
                type="button"
                onClick={() => setSelected(mv.muscle)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-all cursor-pointer ${
                  active?.muscle === mv.muscle
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                {MUSCLE_LABEL[mv.muscle]} {mv.fractional}
              </button>
            ))}
      </div>
    </div>
  );
}
