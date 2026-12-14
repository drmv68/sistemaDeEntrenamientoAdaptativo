export function unitFor(id: string) {
  if (id === 'cardio_zona2') return 'min';
  if (id === 'caminata_granjero') return 'm';
  return 'reps';
}
export function isStrength(id: string) {
  return unitFor(id) === 'reps';
}
