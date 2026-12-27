import type { MuscleId } from '@/types/contracts';

// Una mitad común para frente y espalda. Los dos lados responden al mismo toque.
export type Region = { id: MuscleId; d: string };
export function pair(id: MuscleId, left: string): Region {
  const right = left.replace(/([\d.]+) ([\d.]+)/g, (_, x, y) => 200 - Number(x) + ' ' + y);
  return { id, d: left + ' ' + right };
}
