export function shortChip(name: string) {
  const text = name.split(' (')[0]!.trim();
  return text.length <= 22 ? text : text.slice(0, 21).trimEnd() + '…';
}
