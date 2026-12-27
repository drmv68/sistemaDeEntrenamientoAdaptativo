import type { Sex } from '@/types/contracts';
import { TIMEZONE } from '@/config/constants';

export type Tone = 'dark' | 'light' | 'auto';
export function accountTone(value: unknown, sex: Sex): Tone {
  return value === 'dark' || value === 'light' || value === 'auto' ? value : sex === 'F' ? 'light' : 'dark';
}
export function scheduledTone(now: Date, zone = TIMEZONE): { light: boolean; delay: number } {
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
    });
  } catch {
    return scheduledTone(now, TIMEZONE);
  }
  const minutes = (n: Date) => {
    const [h, m] = clock.format(n).split(':');
    return Number(h) * 60 + Number(m);
  };
  const current = minutes(now);
  const light = current >= 361 && current < 1080;
  const next = light ? 1080 : 361;
  let delay = ((next - current + 1440) % 1440) * 60000 - now.getSeconds() * 1000 - now.getMilliseconds();
  // El desfase puede cambiar entre ahora y el próximo cambio de tono.
  const offset = minutes(new Date(now.getTime() + delay)) - next;
  if (Math.abs(offset) <= 180) delay -= offset * 60000;
  return { light, delay: Math.max(1, delay) };
}
