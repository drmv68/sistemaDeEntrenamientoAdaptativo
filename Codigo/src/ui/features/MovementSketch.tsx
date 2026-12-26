import { useId } from 'react';
import type { Sketch } from '@/lib/movementSketches';

export function MovementSketch({ frame: f }: { frame: Sketch }) {
  const id = useId();
  const shift = (p: [number, number], dx: number) => [p[0] + dx, p[1]];
  const limb = (from: number[], to: number[], width: number, far = false) => {
    const points = [...from, ...to].join(' ');
    return (
      <g opacity={far ? 0.65 : 1}>
        <polyline points={points} stroke="#73869d" strokeWidth={width} />
        <polyline points={points} stroke="#e4ebf3" strokeWidth={width * 0.7} transform="translate(0 -.65)" />
      </g>
    );
  };
  const shoulder = f.front ? 12 : 0,
    hip = f.front ? 7 : 0;
  return (
    <svg
      viewBox="0 0 160 128"
      className="w-full"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#8292aa" />
          <stop offset=".55" stopColor="#edf3fa" />
          <stop offset="1" stopColor="#a5b4c8" />
        </linearGradient>
      </defs>
      <path d="M8 120H152" stroke="#48566b" />
      {f.support && <path d={f.support} stroke="#62748e" strokeWidth="3" />}
      {f.farLeg && limb(shift(f.hip, hip), f.farLeg, 9, true)}
      {f.farArm && limb(shift(f.shoulder, shoulder), f.farArm, 7, true)}
      {limb(shift(f.hip, -hip), f.leg, 10)}
      {limb(f.head, f.shoulder, 7)}
      <path d={`M${f.shoulder}L${f.hip}`} stroke="#c9d4e1" strokeWidth={f.front ? 26 : 17} />
      <path
        d={`M${f.hip}l${(f.leg[0] - f.hip[0]) * 0.35} ${(f.leg[1] - f.hip[1]) * 0.35}`}
        stroke="#38485d"
        strokeWidth={f.front ? 21 : 16}
      />
      <ellipse cx={f.head[0]} cy={f.head[1]} rx="7.3" ry="8.6" fill={`url(#${id})`} />
      {limb(shift(f.shoulder, -shoulder), f.arm, 7)}
      {f.detail && <path d={f.detail} stroke="#91cde7" strokeWidth="2" />}
      {f.arrow && <path d={f.arrow} stroke="#79dfc9" strokeWidth="2" />}
    </svg>
  );
}
