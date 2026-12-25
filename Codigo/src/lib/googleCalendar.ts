import { eventDetails } from './reminders';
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
  const { summary, description, start, end } = eventDetails(date, turn);
  const local = (d: Date) => compact(new Date(d.getTime() - 5 * 3600000)).slice(0, -1);
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: summary,
    ctz: 'America/Bogota',
    details: description,
    dates: local(start) + '/' + local(end),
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
  const owner = account;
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
      if (owner !== account) throw Error('Cambió la cuenta. Abre los avisos de nuevo.');
      const id = await calendarEventId(owner, turn.originalDate ?? day.date, turn.key);
      const { summary, description, start, end } = eventDetails(day.date, turn);
      const event = {
        summary, description,
        start: { dateTime: start.toISOString(), timeZone: 'America/Bogota' },
        end: { dateTime: end.toISOString(), timeZone: 'America/Bogota' },
        transparency: 'transparent',
        visibility: 'private',
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
      };
      const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
      let result = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ ...event, id }) });
      if (result.status === 409)
        result = await fetch(endpoint + '/' + id, { method: 'PATCH', headers, body: JSON.stringify(event) });
      if (!result.ok) throw Error('Sincronización incompleta');
    }
}

function escapeIcs(text: string): string {
  return text.replace(/\r\n?/g, '\n').replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', '\\n');
}

function compact(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
}

// RFC 5545 cuenta octetos, no caracteres.
function fold(line: string) {
  let result = '';
  let bytes = 0;
  for (const char of line) {
    const point = char.codePointAt(0)!;
    const size = point < 128 ? 1 : point < 2048 ? 2 : point < 65536 ? 3 : 4;
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

export function buildWeekIcs(days: Day[], owner = 'gym'): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GYM Adaptativo//Recordatorios//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (const day of days) {
    for (const turn of day.turns) {
      if (!turn.exercises.length) continue;
      const { summary, description, start, end } = eventDetails(day.date, turn);
      const uid = [owner, turn.originalDate ?? day.date, turn.key].map(encodeURIComponent).join('/');
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + uid + '@gym-adaptativo',
        'DTSTAMP:' + stamp,
        'DTSTART:' + compact(start),
        'DTEND:' + compact(end),
        'CLASS:PRIVATE',
        'TRANSP:TRANSPARENT',
        'SUMMARY:' + escapeIcs(summary),
        'DESCRIPTION:' + escapeIcs(description),
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'TRIGGER:PT0S',
        'DESCRIPTION:' + escapeIcs(summary),
        'END:VALARM',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadWeekIcs(days: Day[], owner = 'gym'): boolean {
  const hasTurns = days.some((d) => d.turns.some((t) => t.exercises.length > 0));
  if (!hasTurns || typeof document === 'undefined') return false;
  const blob = new Blob([buildWeekIcs(days, owner)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mis-entrenamientos.ics';
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
