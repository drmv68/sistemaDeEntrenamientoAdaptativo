import type { MuscleVolume, Sex, StrengthSeries } from '@/types/contracts';
import { clamp, mean } from './math';

// Parámetros de dibujo, sin equivalencia con una medición de composición corporal.
export function bodyShape(
  sex: Sex,
  weightKg: number,
  heightCm: number | null,
  volume: MuscleVolume[],
  strength: StrengthSeries[],
) {
  const reference = sex === 'F' ? 162 : 175;
  const height = heightCm ?? reference;
  const bmi = weightKg / (height / 100) ** 2;
  const relative = mean(
    strength.flatMap((s) =>
      s.points.length && weightKg > 0 ? [clamp(s.points.at(-1)!.e1rm / weightKg, 0, 2) / 2] : [],
    ),
  );
  const stimulus = mean(volume.map((v) => clamp(v.fractional / Math.max(1, v.target_max), 0, 1)));
  const development = clamp((relative + stimulus) / 2, 0, 1);
  const mass = clamp((bmi - 23) / 12, -1, 1);
  return {
    height: clamp(height / reference, 0.93, 1.07),
    shoulders: 1 + 0.08 * mass + development * (sex === 'F' ? 0.08 : 0.12),
    waist: 1 + 0.14 * mass - 0.025 * development,
    hips: 1 + mass * (sex === 'F' ? 0.12 : 0.09) + development * 0.08,
  };
}

// Deformar también el contorno. Los trazados base usan pares de coordenadas absolutas M/L/C.
export function shapePath(d: string, shape: ReturnType<typeof bodyShape>) {
  return d.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (_, x, y) => {
    const mix = (a: number, b: number, from: number, to: number) =>
      a + (b - a) * clamp((Number(y) - from) / (to - from), 0, 1);
    const scale =
      y < 70
        ? mix(1, shape.shoulders, 40, 55)
        : y < 110
          ? mix(shape.shoulders, shape.waist, 75, 110)
          : y < 158
            ? mix(shape.waist, shape.hips, 116, 154)
            : mix(shape.hips, 1, 190, 255);
    return (100 + (Number(x) - 100) * scale).toFixed(2) + ' ' + y;
  });
}
