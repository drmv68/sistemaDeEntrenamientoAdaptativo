export const modes = { auto: 'Automático', stack: 'Apiladas', list: 'Desplegadas' } as const;
export type DeckMode = keyof typeof modes;
export function deckMode(value: string | null): DeckMode {
  return value === 'list' || value === 'stack' ? value : 'auto';
}
// El borde del grupo manda. En pilas más altas que la pantalla evitamos abrir fuera de vista.
export function nearTail(top: number, bottom: number, height: number, remaining: number) {
  return (
    (remaining <= 24 && top < height - 80) ||
    (top <= Math.max(96, height * 0.42) && (bottom <= height - 64 || top <= 96))
  );
}
export function openCard(mode: DeckMode, index: number, count: number, selected: boolean) {
  return mode === 'list' || selected || (mode === 'auto' && index < count);
}
