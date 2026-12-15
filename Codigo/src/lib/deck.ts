export const modes = { auto: 'Automático', stack: 'Apiladas', list: 'Desplegadas' } as const;
export type DeckMode = keyof typeof modes;
export const scrollStep = 95;
export const trackStep = 110;
export function deckMode(value: string | null): DeckMode {
  return value === 'list' || value === 'stack' ? value : 'auto';
}
export function revealCount(scrollY: number, count: number) {
  return Math.min(count, Math.max(0, Math.floor(scrollY / scrollStep)));
}
export function openCard(mode: DeckMode, index: number, count: number, selected: boolean) {
  return mode === 'list' || selected || (mode === 'auto' && index < count);
}
