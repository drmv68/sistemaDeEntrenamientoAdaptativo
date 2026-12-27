import { compareHome } from './home';
import { mondayOfWeek } from '@/lib/calendar';
import { duration } from '@/lib/sessionClock';
import { belongs } from '@/lib/cycle';
import type { Exercise, SessionLog, UserState } from '@/types/contracts';
import { validateTrainingEvidence } from './evidence';
import { addDays } from './math';

export function weekReview(logs: SessionLog[], state: UserState, today: string, catalog: Map<string,Exercise>) {
  const monday = mondayOfWeek(today);
  const previous = addDays(monday,-7);
  const done = logs.filter(l=>l.session_date >= previous && l.session_date <= today &&
    belongs(l,state) && l.closed_at && !l.log_obj.pending_close)
    .sort((a,b)=>b.session_date.localeCompare(a.session_date))
    .map(log=>({log, sets:log.log_obj.sets.filter(s=>s.confirmed !== false &&
      s.confidence_level !== 'estimated' && (!log.log_obj.retroactive || log.log_obj.confirmed?.includes(s.ex_id)))}))
    .filter(entry=>entry.sets.length);
  const week = done.filter(x=>x.log.session_date >= monday);
  let minutes = 0, timed = 0;
  for (const {log,sets} of week) {
    if (log.log_obj.retroactive) continue;
    const clock = duration(sets.filter(s=>!s.late_entry).map(s=>Date.parse(s.done_at)).filter(Number.isFinite),Date.parse(log.closed_at!));
    if (clock) { minutes += clock.minutes; timed++; }
  }
  const sets = week.flatMap(x=>x.sets);
  const ids = new Set(sets.map(s=>s.ex_id));
  const pending = [...ids].find(id=>state.e1rm_map[id]?.pending_jump);
  let win: string | undefined;
  for (const {log,sets:now} of week) {
    if (log.log_obj.deload || log.log_obj.retroactive || log.log_obj.merged) continue;
    const before = done.find(x=>x.log.session_date === addDays(log.session_date,-7) &&
      x.log.day_key === log.day_key && !x.log.log_obj.deload && !x.log.log_obj.retroactive && !x.log.log_obj.merged);
    if (!before) continue;
    for (const id of new Set(now.map(s=>s.ex_id))) {
      const current = now.filter(s=>s.ex_id===id);
      const prior = before.sets.filter(s=>s.ex_id===id);
      const kg = current[0]!.kg;
      if (state.e1rm_map[id]?.pending_jump || current.length!==prior.length ||
          ![...current,...prior].every(s=>validateTrainingEvidence(s) && s.kg===kg)) continue;
      const a = prior.reduce((n,s)=>n+s.reps,0);
      const b = current.reduce((n,s)=>n+s.reps,0);
      if (b>a && catalog.has(id)) {
        win = catalog.get(id)!.name+' · Con '+kg+' kg pasaste de '+a+' a '+b+' repeticiones en '+current.length+' series frente al mismo turno de la semana pasada.';
        break;
      }
    }
    if (win) break;
  }
  const comparisons = compareHome(state.recentTraining,monday,today,catalog);
  return { ...(comparisons.length ? {comparisons} : {}), monday, days:new Set(week.map(x=>x.log.session_date)).size, sessions:week.length,
    sets:sets.length, exercises:ids.size, minutes, timed, win,
    caution:pending ? (catalog.get(pending)?.name ?? 'Un ejercicio')+' tuvo un cambio de carga poco habitual. Revisa la máquina y el peso antes de repetirlo.' : undefined,
    daily:Array.from({length:7},(_,i)=>week.filter(x=>x.log.session_date===addDays(monday,i)).reduce((n,x)=>n+x.sets.length,0)) };
}

export type WeekReview = ReturnType<typeof weekReview>;
export type RestCoach = { review: WeekReview; next?: {
  label:string; date:string; exercises:string[]; minutes:number; focus:string; optional:boolean;
} };
