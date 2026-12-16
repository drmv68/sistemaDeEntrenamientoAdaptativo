import type { UserState } from '@/types/contracts';
export interface WarmupItem {
  id: string;
  ex_id?: string;
  name: string;
  sets: number;
  note?: string;
}
export type Warmup = { items?: WarmupItem[]; state?: 'done' | 'skipped' };
export type WarmupPrefs = {
  templates: Record<string, WarmupItem[]>;
  today?: { date: string; run: string; turns: Record<string, 'done' | 'skipped'> };
};
export function warmupFor(prefs: WarmupPrefs | undefined, day: string, date: string, run: string): Warmup {
  const current = prefs?.today;
  return {
    items: prefs?.templates['turn:' + day],
    state: current?.date === date && current.run === run ? current.turns['turn:' + day] : undefined,
  };
}
export function mergeWarmup(
  state: UserState,
  day: string,
  date: string,
  run: string,
  change: Warmup,
): WarmupPrefs {
  const prefs = state.warmup;
  const key = 'turn:' + day;
  const templates = { ...prefs?.templates };
  if (change.items) {
    delete templates[key];
    templates[key] = change.items;
  }
  let today = prefs?.today;
  if (change.state && (!today || today.run !== run || today.date <= date)) {
    const previous = today?.run === run && today.date === date ? today.turns : {};
    today = { date, run, turns: { ...previous, [key]: change.state } };
  }
  return { templates: Object.fromEntries(Object.entries(templates).slice(-28)), today };
}
