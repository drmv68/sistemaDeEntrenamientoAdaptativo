import { E1RM_REP_CAP, EPLEY_DIVISOR, EPLEY_LINEAR, EPLEY_DAMPING } from '@/config/constants';

export function roundTo(x: number, step: number): number {
  if (step <= 0) return x;
  return Number((Math.round(x / step) * step).toFixed(4));
}

export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function sd(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const m = mean(values);
  let acc = 0;
  for (const v of values) {
    const d = v - m;
    acc += d * d;
  }
  return Math.sqrt(acc / (n - 1));
}

export function linearSlope(points: readonly { x: number; y: number }[]): number {
  const n = points.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }
  const mx = sumX / n;
  const my = sumY / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    const dx = p.x - mx;
    num += dx * (p.y - my);
    den += dx * dx;
  }
  return den === 0 ? 0 : num / den;
}

function epleyFactor(reps: number, rir: number) {
  if (reps === 1) return 1;
  const r = clamp(reps + rir, 0, E1RM_REP_CAP);
  const adjusted =
    r <= EPLEY_LINEAR ? r : EPLEY_LINEAR + EPLEY_DAMPING * Math.log1p((r - EPLEY_LINEAR) / EPLEY_DAMPING);
  return 1 + adjusted / EPLEY_DIVISOR;
}

export function epley(kg: number, reps: number, rir = 0) {
  return kg * epleyFactor(reps, rir);
}

export function loadFor(e1rm: number, reps: number, rir = 0) {
  return e1rm / epleyFactor(reps, rir);
}

export function repsFor(e1rm: number, kg: number) {
  if (kg <= 0) return 0;
  if (e1rm === kg) return 1;
  const r = (e1rm / kg - 1) * EPLEY_DIVISOR;
  return clamp(
    r <= EPLEY_LINEAR ? r : EPLEY_LINEAR + EPLEY_DAMPING * Math.expm1((r - EPLEY_LINEAR) / EPLEY_DAMPING),
    0,
    E1RM_REP_CAP,
  );
}

const MS_PER_DAY = 86_400_000;

export function toDateOnly(iso: string): string {
  return iso.slice(0, 10);
}

export function weeksBetween(dateA: string, dateB: string): number {
  const a = Date.parse(`${toDateOnly(dateA)}T00:00:00Z`);
  const b = Date.parse(`${toDateOnly(dateB)}T00:00:00Z`);
  return (b - a) / (7 * MS_PER_DAY);
}

export function addDays(dateIso: string, days: number): string {
  const d = new Date(`${toDateOnly(dateIso)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
