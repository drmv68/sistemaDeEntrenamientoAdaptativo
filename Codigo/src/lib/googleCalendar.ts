import { turnHour } from '@/config/constants';
import type { Turn } from '@/ui/features/Week';
import { account } from './apiClient';

type Day = { date: string; turns: Turn[] };
const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
type Token = { access_token?: string };
type Identity = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (token: Token) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
    };
  };
};
function identity() {
  return (window as Window & { google?: Identity }).google;
}

export function calendarLink(date: string, turn: Turn) {
  const day = date.replaceAll('-', '');
  const h = turnHour(turn.key);
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Entrenamiento · ' + turn.label,
    ctz: 'America/Bogota',
    details: turn.exercises.join('\n'),
    dates:
      day + 'T' + String(h).padStart(2, '0') + '0000/' + day + 'T' + String(h + 1).padStart(2, '0') + '0000',
  });
  return 'https://calendar.google.com/calendar/render?' + query;
}

export function loadCalendar() {
  if (identity()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(Error('Google no está disponible.'));
    document.head.appendChild(script);
  });
}

export async function calendarEventId(owner: string, date: string, key: string) {
  const input = new TextEncoder().encode([owner, date, key].join('|'));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', input)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

export async function syncWeek(days: Day[]) {
  const google = identity();
  if (!clientId || !google) throw Error('Conecta Google Calendar.');
  const token = await new Promise<string>((resolve, reject) => {
    google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/calendar.events.owned',
        callback: (r) => (r.access_token ? resolve(r.access_token) : reject(Error())),
        error_callback: () => reject(Error()),
      })
      .requestAccessToken();
  });
  // Una sola dirección. Identificadores estables por fecha y turno, sin almacenar tokens.
  const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  for (const day of days)
    for (const turn of day.turns) {
      const id = await calendarEventId(account, day.date, turn.key);
      const stamp = (h: number) => ({
        dateTime: day.date + 'T' + String(h).padStart(2, '0') + ':00:00-05:00',
        timeZone: 'America/Bogota',
      });
      const hour = turnHour(turn.key);
      const event = {
        summary: 'Entrenamiento · ' + turn.label,
        description: turn.exercises.join('\n'),
        start: stamp(hour),
        end: stamp(hour + 1),
        reminders: {
          useDefault: false,
          overrides: [{ method: 'popup', minutes: 15 }],
        },
      };
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      let result = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ ...event, id }) });
      if (result.status === 409)
        result = await fetch(endpoint + '/' + id, { method: 'PATCH', headers, body: JSON.stringify(event) });
      if (!result.ok) throw Error('Sincronización incompleta');
    }
}

function escapeIcs(text: string): string {
  return text.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', '\\n');
}

/**
 * Genera un archivo .ics estándar (Google Calendar, Apple Calendar y Android)
 * con alarma nativa exactamente 15 minutos antes de cada turno programado.
 */
export function buildWeekIcs(days: Day[], owner = 'gym'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GYM Adaptativo//Recordatorios 15m//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const day of days) {
    const compact = day.date.replaceAll('-', '');
    for (const turn of day.turns) {
      if (!turn.exercises.length) continue;
      const h = turnHour(turn.key);
      const start = `${compact}T${String(h).padStart(2, '0')}0000`;
      const end = `${compact}T${String(h + 1).padStart(2, '0')}0000`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${owner}-${compact}-${turn.key}@gym-adaptativo`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=America/Bogota:${start}`,
        `DTEND;TZID=America/Bogota:${end}`,
        `SUMMARY:${escapeIcs('Entrenamiento · ' + turn.label)}`,
        `DESCRIPTION:${escapeIcs(turn.exercises.join('\n'))}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:-PT15M',
        'DESCRIPTION:Tu entrenamiento inicia en 15 minutos',
        'END:VALARM',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadWeekIcs(days: Day[], owner = 'gym'): boolean {
  const hasTurns = days.some((d) => d.turns.some((t) => t.exercises.length > 0));
  if (!hasTurns || typeof document === 'undefined') return false;
  const blob = new Blob([buildWeekIcs(days, owner)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'entrenamientos-semana-15min.ics';
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
