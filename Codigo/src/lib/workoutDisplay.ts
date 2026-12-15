export function showEffort(unit: string, position: number, total: number, editing: boolean) {
  return unit === 'reps' && (editing || position === total);
}
export function usesSled(name: string) {
  return /\b(prensa|hack)\b/i.test(name);
}

export function usesPlates(name: string) {
  if (usesSled(name)) return true;
  const text = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/\b(smith|multipower|discos|barra z|barra olimpica|o barra)\b/.test(text)) return true;
  if (/polea|maquina|mancuerna|dominada|barra fija|barra v|jalon/.test(text)) return false;
  return /\b(barra|peso muerto|press (de )?banca|sentadilla libre|hip thrust)\b/.test(text);
}
export function shortChip(name: string) {
  const text = name.split(' (')[0]!.trim();
  return text.length <= 22 ? text : text.slice(0, 21).trimEnd() + '…';
}
