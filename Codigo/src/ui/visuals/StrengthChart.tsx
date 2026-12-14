'use client';
import { useState } from 'react';
import type { StrengthSeries } from '@/types/contracts';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { STATE_COLOR } from '@/ui/tokens/theme';

export interface StrengthChartProps {
  series: StrengthSeries;
}

export function StrengthChart({ series }: StrengthChartProps) {
  const real = series.points;
  const proj = series.projection;
  const all = [...real, ...proj];
  const [idx, setIdx] = useState<number>(Math.max(0, real.length - 1));

  if (all.length === 0) {
    return <p className="text-xs text-[#A1A1AA]">Aún no hay sesiones registradas para este ejercicio.</p>;
  }

  const values = all.map((p) => p.e1rm);
  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);
  const span = Math.max(1, max - min);

  const W = 320;
  const H = 130;
  const padX = 28;
  const padY = 14;
  const plotW = W - padX - 10;
  const plotH = H - padY * 2;

  const coord = (i: number, val: number) => {
    const x = padX + (all.length === 1 ? plotW / 2 : (i / (all.length - 1)) * plotW);
    const y = padY + plotH - ((val - min) / span) * plotH;
    return { x, y };
  };

  const realPts = real.map((p, i) => coord(i, p.e1rm));
  const projPts =
    proj.length > 0 && real.length > 0
      ? [realPts[realPts.length - 1]!, ...proj.map((p, j) => coord(real.length + j, p.e1rm))]
      : [];

  const toLine = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const selPoint = all[idx] ?? all[all.length - 1]!;
  const isProj = idx >= real.length;
  const deltaFirst =
    real.length >= 2 ? Number((selPoint.e1rm - real[0]!.e1rm).toFixed(1)) : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#E4E4E7] truncate">{series.name}</span>
        <SmartDisclosure
          title={series.name}
          trigger={
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#10B981] tabular-nums">
              {selPoint.e1rm} kg {isProj ? '(proyectado)' : ''}
            </span>
          }
          simple={() => (
            <p>
              {isProj
                ? `Si mantienes tu ritmo actual, llegarás cerca de ${selPoint.e1rm} kg estimados el ${selPoint.date}.`
                : deltaFirst > 0
                  ? `Subiste ${deltaFirst} kg de fuerza estimada desde tu primera marca.`
                  : `Tu fuerza estimada el ${selPoint.date} fue de ${selPoint.e1rm} kg.`}
            </p>
          )}
          tech={() => (
            <p>
              Fecha: {selPoint.date} · e1RM: {selPoint.e1rm} kg · Pendiente: {series.slope_week} kg/sem
            </p>
          )}
        />
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label="Curva de fuerza">
        {[min, Math.round((min + max) / 2), max].map((tick) => {
          const y = padY + plotH - ((tick - min) / span) * plotH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={W - 10} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
              <text x={padX - 4} y={y + 3} textAnchor="end" fontSize="9" fill="#71717A">
                {tick}
              </text>
            </g>
          );
        })}

        {realPts.length >= 2 && (
          <polyline
            fill="none"
            stroke={STATE_COLOR.solid}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={toLine(realPts)}
          />
        )}

        {projPts.length >= 2 && (
          <polyline
            fill="none"
            stroke={STATE_COLOR.fire}
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeLinecap="round"
            points={toLine(projPts)}
          />
        )}

        {all.map((p, i) => {
          const pt = coord(i, p.e1rm);
          const active = i === idx;
          const color = i >= real.length ? STATE_COLOR.fire : STATE_COLOR.solid;
          return (
            <circle
              key={`${p.date}-${i}`}
              cx={pt.x}
              cy={pt.y}
              r={active ? 5 : 3.2}
              fill={color}
              stroke="#09090B"
              strokeWidth="1.5"
              onClick={() => setIdx(i)}
              className="cursor-pointer"
            />
          );
        })}
      </svg>
    </div>
  );
}
