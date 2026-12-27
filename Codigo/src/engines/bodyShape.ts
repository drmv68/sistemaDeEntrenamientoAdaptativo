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
  const height = heightCm && Number.isFinite(heightCm) && heightCm > 0 ? heightCm : reference;
  const bmi = weightKg > 0 && Number.isFinite(weightKg) ? weightKg / (height / 100) ** 2 : 23;
  const mass = clamp((bmi - 23) / 12, -1, 1);
  const scaleY = clamp(height / reference, 0.93, 1.07);
  // El contorno femenino solo sigue las medidas. La actividad colorea las zonas.
  if (sex === 'F') {
    return {
      height: scaleY,
      shoulders: 1 + 0.045 * mass,
      waist: 1 + 0.24 * mass,
      hips: 1 + 0.13 * mass,
      thigh: 1 + 0.155 * mass,
      calf: 1 + 0.08 * mass,
    };
  }
  // Mantener la geometría masculina de producción.
  const relative = mean(
    strength.flatMap((s) =>
      s.points.length && weightKg > 0 ? [clamp(s.points.at(-1)!.e1rm / weightKg, 0, 2) / 2] : [],
    ),
  );
  const stimulus = mean(volume.map((v) => clamp(v.fractional / Math.max(1, v.target_max), 0, 1)));
  const development = clamp((relative + stimulus) / 2, 0, 1);
  return {
    height: scaleY,
    shoulders: 1 + 0.08 * mass + development * 0.12,
    waist: 1 + 0.14 * mass - 0.025 * development,
    hips: 1 + mass * 0.09 + development * 0.08,
  };
}

type Shape = ReturnType<typeof bodyShape>;
function horizontalScale(x: number, y: number, shape: Shape) {
  const mix = (a: number, b: number, from: number, to: number) =>
    a + (b - a) * clamp((y - from) / (to - from), 0, 1);
  if (shape.thigh !== undefined) {
    // Los brazos conservan su separación del tronco. Tobillos y pies son estables.
    if (y < 80) return mix(1, shape.shoulders, 42, 54);
    if (y <= 152 && Math.abs(x - 100) >= 37) return mix(shape.shoulders, 1, 80, 138);
    if (y < 108) return mix(shape.shoulders, shape.waist, 80, 106);
    if (y < 140) return mix(shape.waist, shape.hips, 108, 138);
    if (y < 172) return mix(shape.hips, shape.thigh, 140, 172);
    if (y < 202) return mix(shape.thigh, shape.calf, 172, 202);
    return mix(shape.calf, 1, 219, 251);
  }
  if (y < 70) return mix(1, shape.shoulders, 40, 55);
  if (y < 110) return mix(shape.shoulders, shape.waist, 75, 110);
  if (y < 158) return mix(shape.waist, shape.hips, 116, 154);
  return mix(shape.hips, 1, 190, 255);
}

// Deformar también el contorno. Los trazados base usan pares de coordenadas absolutas M/L/C.
export function shapePath(d: string, shape: ReturnType<typeof bodyShape>) {
  return d.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (_, x, y) => {
    const scale = horizontalScale(Number(x), Number(y), shape);
    return (100 + (Number(x) - 100) * scale).toFixed(2) + ' ' + y;
  });
}
