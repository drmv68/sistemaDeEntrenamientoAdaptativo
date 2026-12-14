'use client';
import { useMemo, useState } from 'react';
import { MUSCLE_LABEL, MUSCLE_VIEW } from '@/config/muscles';
import type { MuscleId, MuscleVolume } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { STATE_COLOR } from '@/ui/tokens/theme';

export interface BodyMapSVGProps {
  volume: MuscleVolume[];
  defaultView?: 'front' | 'back';
}

interface RegionShape {
  id: MuscleId;
  d: string;
}

const FRONT_SHAPES: RegionShape[] = [
  { id: 'delt_ant', d: 'M55 46 C44 48 40 58 43 66 L58 62 Z M145 46 C156 48 160 58 157 66 L142 62 Z' },
  { id: 'delt_lat', d: 'M42 54 C35 60 35 72 41 78 L50 68 Z M158 54 C165 60 165 72 159 78 L150 68 Z' },
  { id: 'pecho_sup', d: 'M62 48 L98 52 L98 63 L60 60 Z M138 48 L102 52 L102 63 L140 60 Z' },
  { id: 'pecho_medio', d: 'M60 62 L98 65 L97 82 C80 84 65 79 60 71 Z M140 62 L102 65 L103 82 C120 84 135 79 140 71 Z' },
  { id: 'biceps', d: 'M42 78 L54 74 L52 104 L40 102 Z M158 78 L146 74 L148 104 L160 102 Z' },
  { id: 'antebrazo', d: 'M38 106 L51 107 L46 138 L34 134 Z M162 106 L149 107 L154 138 L166 134 Z' },
  { id: 'core', d: 'M76 85 L124 85 L120 136 L80 136 Z' },
  { id: 'aductores', d: 'M82 142 L98 142 L95 190 L82 186 Z M118 142 L102 142 L105 190 L118 186 Z' },
  { id: 'cuadriceps', d: 'M65 142 L82 142 L82 200 L64 196 Z M135 142 L118 142 L118 200 L136 196 Z' },
];

const BACK_SHAPES: RegionShape[] = [
  { id: 'trapecio', d: 'M78 38 L122 38 L134 54 L100 72 L66 54 Z' },
  { id: 'delt_post', d: 'M46 50 L64 54 L60 72 L42 68 Z M154 50 L136 54 L140 72 L158 68 Z' },
  { id: 'espalda_media', d: 'M74 62 L126 62 L120 92 L80 92 Z' },
  { id: 'dorsal', d: 'M62 66 L76 74 L80 112 L64 102 Z M138 66 L124 74 L120 112 L136 102 Z' },
  { id: 'triceps', d: 'M42 74 L56 74 L53 104 L40 100 Z M158 74 L144 74 L147 104 L160 100 Z' },
  { id: 'abductores', d: 'M64 128 L76 128 L74 152 L62 148 Z M136 128 L124 128 L126 152 L138 148 Z' },
  { id: 'gluteo', d: 'M74 126 L99 126 L98 158 L70 152 Z M126 126 L101 126 L102 158 L130 152 Z' },
  { id: 'isquios', d: 'M66 160 L96 160 L94 202 L68 200 Z M134 160 L104 160 L106 202 L132 200 Z' },
  { id: 'gemelos', d: 'M68 208 L92 208 L88 246 L72 246 Z M132 208 L108 208 L112 246 L128 246 Z' },
];

export function BodyMapSVG({ volume, defaultView = 'front' }: BodyMapSVGProps) {
  const [view, setView] = useState<'front' | 'back'>(defaultView);
  const [selected, setSelected] = useState<MuscleId | null>(null);

  const byId = useMemo(() => new Map(volume.map((v) => [v.muscle, v])), [volume]);
  const shapes = view === 'front' ? FRONT_SHAPES : BACK_SHAPES;
  const viewMuscles = useMemo(
    () => volume.filter((v) => MUSCLE_VIEW[v.muscle] === view),
    [volume, view],
  );
  const active = (selected && MUSCLE_VIEW[selected] === view ? byId.get(selected) : null) ?? viewMuscles[0];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-xl bg-black/40 p-1 border border-white/[0.06]">
          {(['front', 'back'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                view === v ? 'bg-white/10 text-[#F4F4F5]' : 'text-[#A1A1AA]'
              }`}
            >
              {v === 'front' ? 'Frente' : 'Espalda'}
            </button>
          ))}
        </div>

        {active && (
          <SmartDisclosure
            title={MUSCLE_LABEL[active.muscle]}
            trigger={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-[#F4F4F5]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: active.alert === 'high' ? STATE_COLOR.fire : STATE_COLOR.solid }}
                />
                {MUSCLE_LABEL[active.muscle]} · {active.fractional}
              </span>
            }
            simple={() => (
              <p>
                <strong>{MUSCLE_LABEL[active.muscle]}</strong>: llevas{' '}
                <strong>{active.fractional}</strong> de {active.target_min}–{active.target_max} series
                efectivas esta semana.
                {active.alert === 'high'
                  ? ' Zona muy cargada, no agregues más.'
                  : active.alert === 'low'
                    ? ' Aún tiene margen.'
                    : ' En punto ideal.'}
              </p>
            )}
            tech={() => (
              <p>
                Directas: {active.direct} · Indirectas: {active.indirect} (×0.5) ={' '}
                {active.fractional} fraccionales · Meta: {active.target_min}–{active.target_max}
              </p>
            )}
          />
        )}
      </div>

      <svg
        viewBox="0 0 200 256"
        className="mx-auto h-56 w-48 select-none"
        role="img"
        aria-label={`Mapa muscular ${view === 'front' ? 'frontal' : 'trasero'}`}
      >
        {/* Cabeza guía minimalista */}
        <circle cx="100" cy="20" r="13" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)" />
        {shapes.map((s) => {
          const mv = byId.get(s.id);
          const heat = mv?.heat ?? 0;
          const color = mv?.alert === 'high' ? STATE_COLOR.fire : STATE_COLOR.solid;
          const isSel = active?.muscle === s.id;
          return (
            <path
              key={s.id}
              data-muscle={s.id}
              d={s.d}
              fill={color}
              fillOpacity={0.14 + heat * 0.86}
              stroke={isSel ? '#F4F4F5' : 'rgba(255,255,255,0.16)'}
              strokeWidth={isSel ? 1.5 : 0.8}
              onClick={() => setSelected(s.id)}
              className="cursor-pointer transition-opacity duration-150 hover:opacity-90"
            />
          );
        })}
      </svg>

      <div className="flex flex-wrap gap-1.5">
        {viewMuscles.map((mv) => (
          <button
            key={mv.muscle}
            type="button"
            onClick={() => setSelected(mv.muscle)}
            className={`rounded-full px-2.5 py-1 text-[11px] border transition-colors cursor-pointer ${
              active?.muscle === mv.muscle
                ? 'border-white/30 bg-white/10 text-[#F4F4F5]'
                : 'border-white/[0.06] bg-black/25 text-[#A1A1AA]'
            }`}
          >
            {MUSCLE_LABEL[mv.muscle]} {mv.fractional}
          </button>
        ))}
      </div>
    </div>
  );
}
