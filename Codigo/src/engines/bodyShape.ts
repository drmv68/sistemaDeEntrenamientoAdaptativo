import type { Sex } from '@/types/contracts';
import { clamp } from './math';

// Parámetros de dibujo, sin equivalencia con una medición de composición corporal.
export function bodyShape(sex: Sex, weightKg: number, heightCm: number | null) {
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
      detail: 0.2,
    };
  }
  // Ajustes ilustrativos. La actividad semanal solo modifica el color del mapa.
  return {
    height: scaleY,
    shoulders: 1 + 0.065 * mass,
    waist: 1 + 0.29 * mass,
    hips: 1 + 0.12 * mass,
    thigh: 1 + 0.135 * mass,
    calf: 1 + 0.075 * mass,
    detail: 0.22 - 0.13 * Math.abs(mass),
  };
}

type Shape = ReturnType<typeof bodyShape>;
function horizontalScale(x: number, y: number, shape: Shape) {
  const mix = (a: number, b: number, from: number, to: number) =>
    a + (b - a) * clamp((y - from) / (to - from), 0, 1);
  // Los brazos conservan su separación del tronco. Tobillos y pies son estables.
  if (y < 80) return mix(1, shape.shoulders, 42, 54);
  if (y <= 152 && Math.abs(x - 100) >= 37) return mix(shape.shoulders, 1, 80, 138);
  if (y < 108) return mix(shape.shoulders, shape.waist, 80, 106);
  if (y < 140) return mix(shape.waist, shape.hips, 108, 138);
  if (y < 172) return mix(shape.hips, shape.thigh, 140, 172);
  if (y < 202) return mix(shape.thigh, shape.calf, 172, 202);
  return mix(shape.calf, 1, 219, 251);
}

// Deformar también el contorno. Los trazados base usan pares de coordenadas absolutas M/L/C.
export function shapePath(d: string, shape: ReturnType<typeof bodyShape>) {
  return d.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (_, x, y) => {
    const scale = horizontalScale(Number(x), Number(y), shape);
    return (100 + (Number(x) - 100) * scale).toFixed(2) + ' ' + y;
  });
}
