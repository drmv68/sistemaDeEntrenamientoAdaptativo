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
    return (
      <p className="text-xs text-[var(--muted)]">Aún no hay sesiones registradas para este ejercicio.</p>
    );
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

  const start = Date.parse(all[0]!.date);
  const elapsed = Date.parse(all[all.length-1]!.date)-start;
  const coord = (i: number, val: number) => {
    const x = padX + (elapsed > 0 ? (Date.parse(all[i]!.date)-start)/elapsed*plotW : plotW/2);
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
  const deltaFirst = real.length >= 2 ? Number((selPoint.e1rm - real[0]!.e1rm).toFixed(1)) : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-soft)] truncate">{series.name}</span>
        <SmartDisclosure
          hover
          title={series.name}
          trigger={
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
              {selPoint.e1rm} kg {isProj ? '(proyectado)' : ''}
            </span>
          }
          simple={() => (
            <p>
              {isProj
                ? `Si mantienes tu ritmo actual, el pronóstico es de ${selPoint.e1rm} kg estimados el ${selPoint.date}.`
                : deltaFirst > 0
                  ? `Subiste ${deltaFirst} kg de fuerza estimada desde el primer registro visible.`
                  : `Tu fuerza estimada el ${selPoint.date} fue de ${selPoint.e1rm} kg.`}
            </p>
          )}
          tech={() => (
            <p>
              Fecha: {selPoint.date} · Máximo estimado {selPoint.e1rm} kg · Pendiente histórica {series.slope_week}{' '}
              kg/sem
            </p>
          )}
        />
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Curva de fuerza"
      >
        {[min, Math.round((min + max) / 2), max].map((tick) => {
          const y = padY + plotH - ((tick - min) / span) * plotH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={W - 10} y2={y} stroke="var(--border)" strokeWidth="1" />
              <text x={padX - 4} y={y + 3} textAnchor="end" fontSize="9" fill="var(--faint)">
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
          const { x, y } = coord(i, p.e1rm);
          const selected = i === idx;
          const color = i >= real.length ? STATE_COLOR.fire : STATE_COLOR.solid;
          return (
            <g key={`${p.date}-${i}`} className="cursor-pointer" onClick={() => setIdx(i)}>
              <circle cx={x} cy={y} r="10" fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={selected ? 4.5 : 3}
                fill={color}
                stroke={selected ? 'var(--text)' : 'none'}
                strokeWidth="1.5"
              />
            </g>
          );
        })}
      </svg>
      <p aria-live="polite" className="text-center text-xs tabular-nums text-[var(--muted)]">
        {isProj ? 'Proyección' : 'Máximo estimado'} · {selPoint.date.split('-').reverse().join('/')} · {selPoint.e1rm} kg
      </p>
      {all.length>1 && <input type="range" min={0} max={all.length-1} step={1}
        aria-label="Recorrer el historial y las proyecciones"
        aria-valuetext={selPoint.date+' · '+selPoint.e1rm+' kg'+(isProj?' proyectados':' estimados')}
        className="h-10 w-full accent-[var(--accent)]" value={Math.min(idx,all.length-1)} onChange={e=>setIdx(Number(e.target.value))}/>}
    </div>
  );
}
