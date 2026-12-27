import { duration } from '@/lib/sessionClock';
import { E1RM_REP_CAP } from '@/config/constants';
import type { SessionLog, SetLog } from '@/types/contracts';
import { epley, roundTo } from './math';
import { isStrength } from './units';

export function best(sets: SetLog[]) {
  const values = new Map<string, number>();
  for (const s of sets) {
    if (s.homeUnit || s.confirmed === false || !isStrength(s.ex_id) || s.kg <= 0 || s.reps <= 0 || s.reps > E1RM_REP_CAP)
      continue;
    // Comparación homogénea, incluso si el usuario decidió omitir su esfuerzo.
    values.set(s.ex_id, Math.max(values.get(s.ex_id) ?? 0, epley(s.kg, s.reps)));
  }
  return values;
}

export function weeklySummary(log: SessionLog, history: SessionLog[]) {
  const sets = log.log_obj.sets;
  const stamps = sets.filter(s => !s.late_entry).map((s) => Date.parse(s.done_at)).filter(Number.isFinite);
  const time = log.log_obj.retroactive ? null : duration(stamps, Date.parse(log.closed_at ?? ''), Date.parse(log.log_obj.watch_started_at ?? ''));
  const previous = history.filter(l => l.closed_at && !l.log_obj.pending_close &&
      l.session_date < log.session_date && l.day_key === log.day_key &&
      l.plan_id === log.plan_id && l.log_obj.run_id === log.log_obj.run_id &&
      l.log_obj.sets.length > 0)
    .sort((a,b)=>b.session_date.localeCompare(a.session_date))[0];
  const reference = previous?.session_date ?? '';
  const measured = (l: SessionLog) =>
    l.log_obj.retroactive
      ? l.log_obj.sets.filter((s) => l.log_obj.confirmed?.includes(s.ex_id))
      : l.log_obj.sets;
  const then = best(previous ? measured(previous) : []);
  const now = best(measured(log));
  const changes = Array.from(now).flatMap(([id, value]) => {
    const old = then.get(id);
    return old ? [(value / old - 1) * 100] : [];
  });
  changes.sort((a,b)=>a-b);
  const mid = Math.floor(changes.length/2);
  const median = !changes.length ? 0 : changes.length % 2 ? changes[mid]! : (changes[mid-1]! + changes[mid]!)/2;
  return {
    minutes: time?.minutes ?? null,
    ...(time ? {duration_source: time.clamped ? 'clamped' : time.measured ? 'measured' : 'estimated'} : {}),
    sets: sets.length,
    exercises: new Set(sets.map((s) => s.ex_id)).size,
    reference,
    matched: changes.length,
    percent: changes.length ? roundTo(median, 0.1) : null,
    baseline: !previous,
  };
}

// Hasta tres ejercicios con más fechas comparables, sin mezclar ciclos ni descargas.
export function cycleChanges(logs: SessionLog[]) {
  const series = new Map<string,Map<string,number>>();
  for (const l of logs) {
    if (!l.closed_at || l.log_obj.pending_close || l.log_obj.deload || l.log_obj.retroactive) continue;
    for (const [id,kg] of best(l.log_obj.sets)) {
      const dates = series.get(id) ?? new Map<string,number>();
      dates.set(l.session_date,Math.max(kg,dates.get(l.session_date) ?? 0));
      series.set(id,dates);
    }
  }
  return Object.fromEntries([...series].filter(([,v])=>v.size >= 2)
    .sort((a,b)=>b[1].size-a[1].size).slice(0,3).map(([id,dates])=>{
      const values = [...dates].sort(([a],[b])=>a.localeCompare(b));
      return [id,roundTo(100*(values.at(-1)![1]/values[0]![1]-1),0.1)];
    }));
}
