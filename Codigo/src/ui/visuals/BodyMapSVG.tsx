'use client';
import * as female from './femaleMap';
import { GymZoneDetail } from './GymZoneDetail';
import { HomeZoneDetail, stages } from './HomeZoneDetail';
import type { HomeZone } from '@/engines/homeActivity';
import { bodyShape, shapePath } from '@/engines/bodyShape';
import { useMemo, useState } from 'react';
import { MUSCLE_LABEL, MUSCLE_VIEW } from '@/config/muscles';
import type { MuscleId, MuscleVolume, Sex, StrengthSeries } from '@/types/contracts';


export interface BodyMapSVGProps {
  homeZones?: HomeZone[];
  volume: MuscleVolume[];
  weightKg: number;
  heightCm: number | null;
  strength: StrengthSeries[];
  sex?: Sex;
  defaultView?: 'front' | 'back';
}

interface RegionShape {
  id: MuscleId;
  d: string;
}

// Siluetas anatómicas base translúcidas (dan contorno humano completo detrás de los grupos)
const SILHOUETTE_M_FRONT =
  'M100 10 C91 10 86 17 86 25 C86 33 91 39 94 42 L94 47 C82 48 64 50 53 56 C43 62 38 74 36 92 L30 132 C29 138 33 141 37 139 L44 128 L52 96 L56 122 L62 142 C58 164 58 190 64 212 L68 258 C68 265 76 268 82 264 L85 248 L92 204 L97 166 L100 164 L103 166 L108 204 L115 248 L118 264 C124 268 132 265 132 258 L136 212 C142 190 142 164 138 142 L144 122 L148 96 L156 128 L163 139 C167 141 171 138 170 132 L164 92 C162 74 157 62 147 56 C136 50 118 48 106 47 L106 42 C109 39 114 33 114 25 C114 17 109 10 100 10 Z';

const FRONT_M: RegionShape[] = [
  {
    id: 'delt_ant',
    d: 'M61 52 C51 54 46 62 48 70 C54 71 61 66 64 59 Z M139 52 C149 54 154 62 152 70 C146 71 139 66 136 59 Z',
  },
  {
    id: 'delt_lat',
    d: 'M48 60 C41 66 39 78 44 86 C49 82 52 75 51 67 Z M152 60 C159 66 161 78 156 86 C151 82 148 75 149 67 Z',
  },
  {
    id: 'pecho_sup',
    d: 'M66 53 C77 53 89 55 98 58 L98 67 C85 66 72 64 63 61 Z M134 53 C123 53 111 55 102 58 L102 67 C115 66 128 64 137 61 Z',
  },
  {
    id: 'pecho_medio',
    d: 'M63 63 C75 66 88 68 98 69 L97 86 C82 88 68 83 62 74 Z M137 63 C125 66 112 68 102 69 L103 86 C118 88 132 83 138 74 Z',
  },
  {
    id: 'biceps',
    d: 'M45 86 C52 84 57 88 55 104 C53 112 46 114 41 110 C39 101 40 92 45 86 Z M155 86 C148 84 143 88 145 104 C147 112 154 114 159 110 C161 101 160 92 155 86 Z',
  },
  {
    id: 'antebrazo',
    d: 'M40 113 C47 114 51 118 47 137 C43 142 36 140 34 134 C35 125 37 118 40 113 Z M160 113 C153 114 149 118 153 137 C157 142 164 140 166 134 C165 125 163 118 160 113 Z',
  },
  {
    id: 'core',
    d: 'M76 90 C88 88 112 88 124 90 C123 110 120 128 117 143 C106 146 94 146 83 143 C80 128 77 110 76 90 Z',
  },
  {
    id: 'aductores',
    d: 'M82 148 L98 150 C97 172 95 190 91 200 C85 194 82 174 82 148 Z M118 148 L102 150 C103 172 105 190 109 200 C115 194 118 174 118 148 Z',
  },
  {
    id: 'cuadriceps',
    d: 'M64 146 C72 144 80 147 82 156 C83 178 82 198 79 212 C69 212 63 198 61 180 C60 166 61 154 64 146 Z M136 146 C128 144 120 147 118 156 C117 178 118 198 121 212 C131 212 137 198 139 180 C140 166 139 154 136 146 Z',
  },
];

const BACK_M: RegionShape[] = [
  { id: 'trapecio', d: 'M82 44 C94 42 106 42 118 44 L132 58 C120 68 109 76 100 81 C91 76 80 68 68 58 Z' },
  {
    id: 'delt_post',
    d: 'M51 56 C61 56 68 62 66 74 C58 78 49 77 45 71 C45 64 47 59 51 56 Z M149 56 C139 56 132 62 134 74 C142 78 151 77 155 71 C155 64 153 59 149 56 Z',
  },
  { id: 'espalda_media', d: 'M75 69 C88 73 112 73 125 69 L120 102 C108 105 92 105 80 102 Z' },
  {
    id: 'dorsal',
    d: 'M62 74 C70 76 76 84 78 112 C72 122 66 122 63 110 C60 96 59 84 62 74 Z M138 74 C130 76 124 84 122 112 C128 122 134 122 137 110 C140 96 141 84 138 74 Z',
  },
  {
    id: 'triceps',
    d: 'M44 79 C52 78 56 84 54 106 C51 112 45 113 41 108 C39 98 40 86 44 79 Z M156 79 C148 78 144 84 146 106 C149 112 155 113 159 108 C161 98 160 86 156 79 Z',
  },
  {
    id: 'abductores',
    d: 'M61 136 C68 134 74 140 73 158 C68 164 62 162 59 152 Z M139 136 C132 134 126 140 127 158 C132 164 138 162 141 152 Z',
  },
  {
    id: 'gluteo',
    d: 'M73 134 C84 132 96 134 99 140 L98 168 C86 172 74 167 70 156 C69 146 70 139 73 134 Z M127 134 C116 132 104 134 101 140 L102 168 C114 172 126 167 130 156 C131 146 130 139 127 134 Z',
  },
  {
    id: 'isquios',
    d: 'M66 170 C77 173 91 173 96 170 L93 212 C84 215 74 214 68 208 C65 196 64 182 66 170 Z M134 170 C123 173 109 173 104 170 L107 212 C116 215 126 214 132 208 C135 196 136 182 134 170 Z',
  },
  {
    id: 'gemelos',
    d: 'M69 218 C78 215 88 216 92 224 C92 242 87 254 81 258 C74 254 69 240 69 218 Z M131 218 C122 215 112 216 108 224 C108 242 113 254 119 258 C126 254 131 240 131 218 Z',
  },
];

export function BodyMapSVG({
  volume,
  homeZones,
  weightKg,
  heightCm,
  strength,
  sex = 'M',
  defaultView = 'front',
}: BodyMapSVGProps) {
  const shape = useMemo(
    () => bodyShape(sex, weightKg, heightCm, volume, strength),
    [sex, weightKg, heightCm, volume, strength],
  );
  const [view, setView] = useState<'front' | 'back'>(defaultView);
  const [selected, setSelected] = useState<MuscleId | null>(null);

  const byId = useMemo(() => new Map(volume.map((v) => [v.muscle, v])), [volume]);
  // Seleccionar otra zona o cambiar de tono no recalcula los trazados.
  const {shapes,silhouette,contours} = useMemo(()=>{
    const regions = sex === 'F' ? female[view] : view === 'front' ? FRONT_M : BACK_M;
    return {
      shapes: regions.map(s=>({...s,d:shapePath(s.d,shape)})),
      silhouette:shapePath(sex === 'F' ? female.outline : SILHOUETTE_M_FRONT,shape),
      contours:sex==='F'?shapePath(female.contours[view],shape):null,
    };
  },[shape,sex,view]);

  const viewMuscles = useMemo(() => volume.filter((v) => MUSCLE_VIEW[v.muscle] === view), [volume, view]);
  const active =
    (selected && MUSCLE_VIEW[selected] === view ? byId.get(selected) : null) ??
    viewMuscles.find((v) => v.fractional > 0) ??
    viewMuscles[0];

  const visibleZones = homeZones?.filter(z=>MUSCLE_VIEW[z.muscle]===view);
  const zone = visibleZones?.find(z=>z.muscle===selected) ??
    visibleZones?.find(z=>z.sources.length) ?? visibleZones?.find(z=>z.target) ?? visibleZones?.[0];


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
              <stop offset="0%" stopColor="var(--accent)" />
              <stop offset="100%" stopColor="var(--map-end)" />
            </linearGradient>
            <linearGradient id={`muscleHigh-${sex}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="var(--fire)" />
              <stop offset="100%" stopColor="var(--gold)" />
            </linearGradient>
            <linearGradient id={`bodyBase-${sex}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--secondary)" stopOpacity="0.1" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.045" />
            </linearGradient>
            <filter id="muscleGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation={sex==='F'?1.1:2.2} result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g transform={`translate(0 137) scale(1 ${shape.height}) translate(0 -137)`}>
            {/* Silueta corporal completa translúcida */}
            <path
              d={silhouette}
              fill={`url(#bodyBase-${sex})`}
              stroke="var(--border-hi)"
              strokeWidth="1.2"
            />

            {/* Grupos musculares interactivos con brillo reactivo */}
            {shapes.map((s) => {
              const mv = byId.get(s.id);
              const heat = mv?.heat ?? 0;
              const isHigh = mv?.alert === 'high';
              const home = homeZones?.find(z=>z.muscle===s.id);
              const isSel = (home ? zone : active)?.muscle === s.id;
              const fillUrl = isHigh ? `url(#muscleHigh-${sex})` : `url(#muscleNorm-${sex})`;
              const baseOpacity = 0.14 + heat * 0.86;

              return (
                <path
                  key={s.id}
                  data-muscle={s.id}
                  d={s.d}
                  fill={home ? stages[home.state].color : fillUrl}
                  fillOpacity={home ? (home.state==='pending'?0.44:1) : baseOpacity}
                  filter={isSel || (!home && heat >= 0.6) ? 'url(#muscleGlow)' : undefined}
                  stroke={isSel ? 'var(--text)' : 'var(--border-hi)'}
                  strokeWidth={isSel ? 1.6 : 0.75}
                  onClick={() => setSelected(s.id)}
                  className="cursor-pointer transition-all duration-200 hover:brightness-110"
                />
              );
            })}
            {contours && <path d={contours} pointerEvents="none" fill="none" stroke="var(--text)" strokeOpacity="0.2" strokeLinecap="round" strokeWidth="0.7" />}
          </g>
        </svg>
      </div>

      {zone && <HomeZoneDetail zone={zone} />}
      {!homeZones && active && <GymZoneDetail key={active.muscle} zone={active}/>}
      <div className="flex flex-wrap gap-1.5">
        {visibleZones ? visibleZones.map(z=>(
          <button type="button" key={z.muscle} aria-pressed={zone?.muscle===z.muscle}
            onClick={()=>setSelected(z.muscle)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-xs aria-pressed:border-[var(--accent)]">
            <span aria-hidden="true" className="size-2 rounded-full" style={{background:stages[z.state].color}}/>
            {MUSCLE_LABEL[z.muscle]}
          </button>
        )) : viewMuscles.map((mv) => (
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
