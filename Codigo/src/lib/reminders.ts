import { mondayOfWeek } from './calendar';
import type { Turn } from '@/ui/features/Week';

export type AgendaDay = { date: string; turns: Turn[] };
export type Schedule = Record<string, string>;
export const defaultTimes = { am: '09:30', pm: '17:00' };
export const slotOf = (turn: Turn) => turn.slot ?? (turn.key.endsWith('_pm') ? 'pm' : 'am');
export const turnId = (date: string, turn: Turn) => (turn.originalDate ?? date) + '/' + turn.key;

export function reminderTime(date: string, turn: Turn, schedule: Schedule = {}) {
  const slot = slotOf(turn);
  return [turn.time, schedule[turnId(date, turn)], schedule[mondayOfWeek(date) + '/' + slot], schedule[slot]]
    .find(t => t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ?? defaultTimes[slot];
}

export function scheduledTurns(days: AgendaDay[], schedule: Schedule) {
  return days.flatMap(({ date, turns }) => turns.filter(t => !t.started && t.exercises.length)
    .map(turn => {
      const time = reminderTime(date, turn, schedule);
      return { date, week: mondayOfWeek(date), id: turnId(date, turn),
        at: Date.parse(date + 'T' + time + ':00-05:00'), turn: { ...turn, time } };
    })).sort((a,b) => a.at - b.at);
}

export function eventDetails(date: string, turn: Turn) {
  const time = reminderTime(date, turn);
  const start = new Date(date + 'T' + time + ':00-05:00');
  const end = new Date(start.getTime() + 3600000);
  const summary = turn.message?.title ?? 'Entrenamiento · ' + turn.label;
  const description = [turn.message && turn.label, ...turn.exercises, turn.message?.body,
    turn.message?.personal && 'Papi, ' + turn.message.personal[0]?.toLowerCase() + turn.message.personal.slice(1)]
    .filter(Boolean).join('\n');
  return { summary, description, start, end };
}
