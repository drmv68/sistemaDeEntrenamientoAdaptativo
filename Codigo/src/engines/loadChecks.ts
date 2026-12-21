// Una advertencia permite corregir un dictado. El aprendizaje exige repetición independiente.
export function unusualSet(kg: number, reps: number, weight: number, target: number) {
  return (
    ![kg, reps, weight, target].every(Number.isFinite) ||
    kg >= 500 ||
    kg > Math.max(weight * 1.5, weight + 15) ||
    (weight > 0 && kg < weight / 2) ||
    reps > Math.max(2 * target, target + 10)
  );
}

export function validCalibration(kg: number, reps: number, rir: number, reference: number) {
  return (
    Number.isFinite(kg) &&
    kg > 0 &&
    kg <= 1000 &&
    Number.isFinite(reference) &&
    reference > 0 &&
    kg <= Math.max(3 * reference, reference + 15) &&
    Number.isInteger(reps) &&
    reps >= 1 &&
    reps <= 30 &&
    Number.isInteger(rir) &&
    rir >= 0 &&
    rir <= 10
  );
}
