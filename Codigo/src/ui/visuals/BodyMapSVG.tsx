'use client';
import { HomeZoneDetail, stages } from './HomeZoneDetail';
import type { HomeZone } from '@/engines/homeActivity';
import { bodyShape, shapePath } from '@/engines/bodyShape';
import { useMemo, useState } from 'react';
import { MUSCLE_LABEL, MUSCLE_VIEW } from '@/config/muscles';
import type { MuscleId, MuscleVolume, Sex, StrengthSeries } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';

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

const SILHOUETTE_F_FRONT =
  'M100 11 C92 11 87 18 87 26 C87 33 92 39 95 42 L95 48 C84 50 70 52 60 59 C52 65 46 77 43 96 L37 134 C36 139 40 142 44 139 L51 124 L59 95 L66 116 C69 124 68 132 61 142 C53 154 54 172 60 198 L69 258 C70 264 77 266 82 262 L86 244 L94 198 L98 164 L100 162 L102 164 L106 198 L114 244 L118 262 C123 266 130 264 131 258 L140 198 C146 172 147 154 139 142 C132 132 131 124 134 116 L141 95 L149 124 L156 139 C160 142 164 139 163 134 L157 96 C154 77 148 65 140 59 C130 52 116 50 105 48 L105 42 C108 39 113 33 113 26 C113 18 108 11 100 11 Z';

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

// Anatomía femenina estilizada (proporción hombro-cintura-cadera y curvas orgánicas en glúteo/pierna)
const FRONT_F: RegionShape[] = [
  {
    id: 'delt_ant',
    d: 'M66 55 C57 57 53 64 55 71 C61 72 66 67 69 61 Z M134 55 C143 57 147 64 145 71 C139 72 134 67 131 61 Z',
  },
  {
    id: 'delt_lat',
    d: 'M54 63 C48 69 47 79 51 86 C55 83 58 76 57 69 Z M146 63 C152 69 153 79 149 86 C145 83 142 76 143 69 Z',
  },
  {
    id: 'pecho_sup',
    d: 'M71 56 C80 56 90 58 98 61 L98 69 C87 68 76 66 69 63 Z M129 56 C120 56 110 58 102 61 L102 69 C113 68 124 66 131 63 Z',
  },
  {
    id: 'pecho_medio',
    d: 'M69 66 C79 69 89 70 97 72 C98 82 91 88 80 87 C72 86 67 78 69 66 Z M131 66 C121 69 111 70 103 72 C102 82 109 88 120 87 C128 86 133 78 131 66 Z',
  },
  {
    id: 'biceps',
    d: 'M51 87 C57 86 60 91 58 105 C56 112 50 113 47 109 C46 101 47 93 51 87 Z M149 87 C143 86 140 91 142 105 C144 112 150 113 153 109 C154 101 153 93 149 87 Z',
  },
  {
    id: 'antebrazo',
    d: 'M46 113 C52 114 54 119 50 135 C47 139 41 138 40 132 C41 124 43 118 46 113 Z M154 113 C148 114 146 119 150 135 C153 139 159 138 160 132 C159 124 157 118 154 113 Z',
  },
  {
    id: 'core',
    d: 'M81 91 C92 90 108 90 119 91 C116 107 115 119 119 137 C107 142 93 142 81 137 C85 119 84 107 81 91 Z',
  },
  {
    id: 'aductores',
    d: 'M82 146 L98 148 C97 171 94 191 89 201 C83 194 80 173 82 146 Z M118 146 L102 148 C103 171 106 191 111 201 C117 194 120 173 118 146 Z',
  },
  {
    id: 'cuadriceps',
    d: 'M62 144 C71 142 80 146 82 156 C83 178 82 198 78 212 C67 212 60 197 58 176 C57 161 58 151 62 144 Z M138 144 C129 142 120 146 118 156 C117 178 118 198 122 212 C133 212 140 197 142 176 C143 161 142 151 138 144 Z',
  },
];

const BACK_F: RegionShape[] = [
  { id: 'trapecio', d: 'M86 46 C95 44 105 44 114 46 L126 59 C116 68 108 75 100 79 C92 75 84 68 74 59 Z' },
  {
    id: 'delt_post',
    d: 'M58 58 C66 58 72 63 70 74 C63 77 56 76 52 71 C52 65 54 61 58 58 Z M142 58 C134 58 128 63 130 74 C137 77 144 76 148 71 C148 65 146 61 142 58 Z',
  },
  { id: 'espalda_media', d: 'M78 70 C90 73 110 73 122 70 L116 102 C106 104 94 104 84 102 Z' },
  {
    id: 'dorsal',
    d: 'M68 76 C75 78 79 86 80 110 C75 117 70 116 68 106 C66 94 66 84 68 76 Z M132 76 C125 78 121 86 120 110 C125 117 130 116 132 106 C134 94 134 84 132 76 Z',
  },
  {
    id: 'triceps',
    d: 'M50 81 C57 80 60 86 58 106 C55 111 50 112 47 107 C45 98 46 88 50 81 Z M150 81 C143 80 140 86 142 106 C145 111 150 112 153 107 C155 98 154 88 150 81 Z',
  },
  {
    id: 'abductores',
    d: 'M57 137 C65 135 71 142 70 162 C64 167 57 163 55 152 Z M143 137 C135 135 129 142 130 162 C136 167 143 163 145 152 Z',
  },
  {
    id: 'gluteo',
    d: 'M70 132 C82 129 96 133 99 141 L98 172 C84 178 69 171 65 157 C63 146 66 137 70 132 Z M130 132 C118 129 104 133 101 141 L102 172 C116 178 131 171 135 157 C137 146 134 137 130 132 Z',
  },
  {
    id: 'isquios',
    d: 'M64 174 C76 178 90 177 96 174 L92 213 C83 216 73 215 67 209 C63 197 62 185 64 174 Z M136 174 C124 178 110 177 104 174 L108 213 C117 216 127 215 133 209 C137 197 138 185 136 174 Z',
  },
  {
    id: 'gemelos',
    d: 'M69 219 C78 216 87 217 91 225 C90 242 85 254 79 258 C73 254 69 240 69 219 Z M131 219 C122 216 113 217 109 225 C110 242 115 254 121 258 C127 254 131 240 131 219 Z',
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
  const shapes = sex === 'F' ? (view === 'front' ? FRONT_F : BACK_F) : view === 'front' ? FRONT_M : BACK_M;
  const silhouette = sex === 'F' ? SILHOUETTE_F_FRONT : SILHOUETTE_M_FRONT;

  const viewMuscles = useMemo(() => volume.filter((v) => MUSCLE_VIEW[v.muscle] === view), [volume, view]);
  const active =
    (selected && MUSCLE_VIEW[selected] === view ? byId.get(selected) : null) ??
    viewMuscles.find((v) => v.fractional > 0) ??
    viewMuscles[0];

  const visibleZones = homeZones?.filter(z=>MUSCLE_VIEW[z.muscle]===view);
  const zone = visibleZones?.find(z=>z.muscle===selected) ??
    visibleZones?.find(z=>z.sources.length) ?? visibleZones?.find(z=>z.target) ?? visibleZones?.[0];

  const isFem = sex === 'F';
  const activePct = active
    ? Math.min(100, Math.round((active.fractional / Math.max(1, active.target_max)) * 100))
    : 0;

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

        {!homeZones && active && (
          <SmartDisclosure
            hover
            title={MUSCLE_LABEL[active.muscle]}
            trigger={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hi)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--text)] cursor-pointer">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: active.alert === 'high' ? 'var(--fire)' : 'var(--accent)' }}
                />
                {MUSCLE_LABEL[active.muscle]} · {active.fractional}
              </span>
            }
            simple={() => (
              <p>
                <strong>{MUSCLE_LABEL[active.muscle]}</strong>: llevas <strong>{active.fractional}</strong> de{' '}
                {active.target_min}–{active.target_max} series efectivas esta semana.
                {active.sources?.map(source => (
                  <span key={source.name} className="block">{source.name} · {source.sets} {source.direct ? 'directas' : 'indirectas'}</span>
                ))}
                {active.example && <span className="block">Sin series directas. Un ejemplo es {active.example}.</span>}
                {active.alert === 'high'
                  ? ' Zona muy cargada, no agregues más.'
                  : active.alert === 'low'
                    ? ' Aún tiene margen.'
                    : ' En punto ideal.'}
              </p>
            )}
            tech={() => (
              <p>
                Directas: {active.direct} · Indirectas: {active.indirect} (×0.5) = {active.fractional}{' '}
                fraccionales · Meta: {active.target_min}–{active.target_max}
              </p>
            )}
          />
        )}
      </div>

      <div className="relative flex justify-center py-1">
        <svg
          viewBox="0 -9 200 292"
          className="h-64 w-52 select-none transition-all duration-300"
          role="img"
          aria-label={`Mapa muscular ${isFem ? 'femenino' : 'masculino'} ${view === 'front' ? 'frontal' : 'trasero'}`}
        >
          <defs>
            <linearGradient id={`muscleNorm-${sex}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isFem ? '#EC4899' : '#10B981'} />
              <stop offset="100%" stopColor={isFem ? '#A855F7' : '#34D399'} />
            </linearGradient>
            <linearGradient id={`muscleHigh-${sex}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor={isFem ? '#FBBF24' : '#FB923C'} />
            </linearGradient>
            <linearGradient id={`bodyBase-${sex}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isFem ? 'rgba(168,85,247,0.12)' : 'rgba(255,255,255,0.08)'} />
              <stop offset="100%" stopColor={isFem ? 'rgba(236,72,153,0.06)' : 'rgba(255,255,255,0.03)'} />
            </linearGradient>
            <filter id="muscleGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g transform={`translate(0 137) scale(1 ${shape.height}) translate(0 -137)`}>
            {/* Silueta corporal completa translúcida */}
            <path
              d={shapePath(silhouette, shape)}
              fill={`url(#bodyBase-${sex})`}
              stroke={isFem ? 'rgba(147,51,234,0.22)' : 'rgba(255,255,255,0.13)'}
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
              const baseOpacity = isFem ? 0.16 + heat * 0.82 : 0.14 + heat * 0.86;

              return (
                <path
                  key={s.id}
                  data-muscle={s.id}
                  d={shapePath(s.d, shape)}
                  fill={home ? stages[home.state].color : fillUrl}
                  fillOpacity={home ? (home.state==='pending'?0.44:1) : baseOpacity}
                  filter={isSel || (!home && heat >= 0.6) ? 'url(#muscleGlow)' : undefined}
                  stroke={
                    isSel
                      ? isFem
                        ? '#831843'
                        : '#FFFFFF'
                      : isFem
                        ? 'rgba(147,51,234,0.24)'
                        : 'rgba(255,255,255,0.16)'
                  }
                  strokeWidth={isSel ? 1.6 : 0.75}
                  onClick={() => setSelected(s.id)}
                  className="cursor-pointer transition-all duration-200 hover:brightness-110"
                />
              );
            })}
          </g>
        </svg>
      </div>

      {zone && <HomeZoneDetail zone={zone} />}
      {/* Barra interactiva del músculo seleccionado */}
      {!homeZones && active && (
        <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text)]">{MUSCLE_LABEL[active.muscle]}</span>
            <span className="tabular-nums text-[var(--muted)]">
              <strong className="text-[var(--text)]">{active.fractional}</strong> / {active.target_min}–
              {active.target_max} series
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-inset)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${activePct}%`,
                background:
                  active.alert === 'high'
                    ? 'linear-gradient(90deg, #F59E0B, #FBBF24)'
                    : isFem
                      ? 'linear-gradient(90deg, #EC4899, #A855F7)'
                      : 'linear-gradient(90deg, #10B981, #34D399)',
              }}
            />
          </div>
        </div>
      )}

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
