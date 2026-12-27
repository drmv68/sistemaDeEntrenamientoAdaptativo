import { afterEach, expect, it, vi } from 'vitest';
import { messageCalendar } from '@/services/messages';
import { addDays } from '@/engines/math';
import { buildWeekIcs, calendarLink } from '../googleCalendar';
import { reminderTime, scheduledTurns } from '../reminders';
import { planService } from '@/services/planService';
import { todayBogota } from '../calendar';
import type { Turn } from '@/ui/features/Week';

vi.mock('server-only', () => ({}));
vi.mock('@/services/userRepo', () => ({userRepo: {
  getPublic: async () => ({state_obj: {active_plan_id:'a', plan_start_date:'2026-12-21',
    recentTraining:[{date:'2026-12-21'}], custom_swaps:{A:'B'}, day_moves:{}, family_profile_id:'p',
    turn_moves:[{week_monday:'2026-12-21',from_date:'2026-12-21',to_date:'2026-12-22',from_key:'lun',mode:'move'}]}}),
  getExercises: async () => new Map([['B',{name:'Remo'}]]),
  agendaMarks: async () => new Map(),
}}));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({
  from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data:{
    id:'a',weeks_total:3, plan_obj:{schedule:{1:['lun']},weeks:{
      1:{lun:[{ex_id:'A'}]}, 2:{lun:[{ex_id:'C'}]}, 3:{lun:[{ex_id:'D'}]},
    }}
  }})})})})
})}));
afterEach(() => {vi.useRealTimers();});
const turn: Turn = {key:'lun_pm', label:'Lunes', exercises:['Remo']};
const date = '2026-12-28';

it('reserva 60 títulos y textos distintos por ciclo y baraja el siguiente', () => {
  const phrase = messageCalendar('A',false,'2026-12-29T03:00:00Z');
  const all = Array.from({length:120},(_,i)=>phrase(addDays(date,i)));
  for (const cycle of [all.slice(0,60),all.slice(60)]) {
    expect(new Set(cycle.map(x=>x.title)).size).toBe(60);
    expect(new Set(cycle.map(x=>x.body)).size).toBe(60);
  }
  expect(all.slice(0,60)).not.toEqual(all.slice(60));
  expect(all[59]).not.toEqual(all[60]);
});
it('cambia a medianoche de Bogotá y repite la frase del día en otra apertura', () => {
  const before = todayBogota(new Date('2026-12-29T04:59Z'));
  const after = todayBogota(new Date('2026-12-29T05:00Z'));
  const first = messageCalendar('a', true)(before);
  expect(first.personal).toBeTruthy();
  expect(messageCalendar('a',true)(date)).toEqual(first);
  expect(messageCalendar('a')(date).personal).toBeUndefined();
  expect(messageCalendar('a')(after).title).not.toEqual(first.title);
});
it('da prioridad a jornada, semana y plan y sigue el turno al moverlo', () => {
  const moved = {...turn, originalDate:date};
  expect(reminderTime(date,turn)).toBe('17:00');
  expect(reminderTime(date,{...turn,slot:'am'})).toBe('09:30');
  const schedule = {pm:'16:00','2026-12-28/pm':'18:00','2026-12-28/lun_pm':'19:15'};
  expect(reminderTime('2026-12-30',moved,schedule)).toBe('19:15');
  expect(reminderTime('2026-12-30',turn,schedule)).toBe('18:00');
  expect(reminderTime('2027-01-06',turn,schedule)).toBe('16:00');
  expect(reminderTime(date,turn,{pm:'26:13'})).toBe('17:00');
});
it('excluye turnos vacíos e iniciados, ordena y conserva fechas al cruzar medianoche', () => {
  const list=scheduledTurns([{date,turns:[turn,{...turn,started:true},{...turn,exercises:[]},
    {...turn,key:'lun_am'}]}],{pm:'23:40'});
  expect(list.map(x=>x.turn.time)).toEqual(['09:30','23:40']);
  expect(new URL(calendarLink(date,list[1]!.turn)).searchParams.get('dates')).toBe('20261228T234000/20261229T004000');
});
it('exporta una alarma nativa, escapa saltos y conserva el identificador original', () => {
  const message = {title:'Para mí', body:'á'.repeat(110)};
  const create=(day:string)=>buildWeekIcs([{date:day,turns:[{...turn,originalDate:date,message,exercises:['Remo\r\nBEGIN:VEVENT']}]}]);
  const content=create(date);
  expect(content).toContain('DTSTART:20261228T220000Z');
  expect(content).toContain('SUMMARY:Para mí');
  expect(content).toContain('TRIGGER:PT0S');
  expect(content.split('\r\n').filter(x=>x==='BEGIN:VEVENT')).toHaveLength(1);
  expect(content.split('\r\n').every(l=>Buffer.byteLength(l)<=75)).toBe(true);
  expect(content.match(/UID:.+/)?.[0]).toEqual(create('2026-12-30').match(/UID:.+/)?.[0]);
});
it('proyecta tres semanas sin inventar pausas, respeta movimientos y separa perfiles',async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-21T13:00Z'));
  const full=await planService.agenda('p',true);
  expect(full.map(d=>d.date)).toEqual(['2026-12-22','2026-12-28','2027-01-04']);
  expect(full.map(d=>d.turns[0]?.exercises)).toEqual([['Remo'],['C'],['D']]);
  expect(full[0]?.turns[0]?.originalDate).toBe('2026-12-21');
  expect(full[0]?.turns[0]?.message?.personal).toBeTruthy();
  expect((await planService.agenda('other',true))[0]?.turns[0]?.message?.personal).toBeUndefined();
  const week=await planService.agenda('p');
  expect(week).toHaveLength(7);
  expect(week[1]?.turns[0]?.message).toBeUndefined();
});

it('al volver a sincronizar un turno movido actualiza el mismo evento privado en Google', async () => {
  vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID','demo');
  vi.resetModules();
  const request = vi.fn().mockResolvedValueOnce({ok:true}).mockResolvedValueOnce({ok:false,status:409}).mockResolvedValueOnce({ok:true});
  vi.stubGlobal('fetch',request);
  vi.stubGlobal('window',{google:{accounts:{oauth2:{
    initTokenClient:({callback}:{callback:(t:{access_token:string})=>void})=>({
      requestAccessToken:()=>callback({access_token:'test'}),
    }),
  }}}});
  try {
    const {syncWeek}=await import('../googleCalendar');
    const {setAccount}=await import('../apiClient');
    setAccount('demo');
    await syncWeek([{date,turns:[turn]}]);
    await syncWeek([{date:'2026-12-29',turns:[{...turn,originalDate:date,slot:'am'}]}]);
    const first=JSON.parse(request.mock.calls[0]![1].body);
    const [url,patch]=request.mock.calls[2]!;
    expect(url.endsWith('/'+first.id)).toBe(true);
    expect(patch.method).toBe('PATCH');
    expect(JSON.parse(patch.body)).toMatchObject({
      visibility:'private', start:{dateTime:'2026-12-29T14:30:00.000Z'},
      reminders:{useDefault:false,overrides:[{method:'popup',minutes:0}]},
    });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
