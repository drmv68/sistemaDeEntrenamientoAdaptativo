export type Clock = {
  startedAt: number;
  lastSetAt: number;
  restEndAt: number;
  restTargetS: number;
};
const idle = 20 * 60000;

export function validClock(c: Clock | null, now: number, measuring = false): c is Clock {
  return !!c && [c.startedAt,c.lastSetAt,c.restEndAt,c.restTargetS].every(Number.isFinite)
    && c.startedAt <= c.lastSetAt && c.lastSetAt <= now && now - (measuring ? c.restEndAt : c.lastSetAt) <= idle
    && c.restEndAt >= c.lastSetAt && c.restTargetS >= 0;
}

export function recordSet(c: Clock | null, now: number, seconds: number): Clock {
  const restTargetS = Number.isFinite(seconds) ? Math.max(0,Math.round(seconds)) : 0;
  return { startedAt: validClock(c,now) ? c.startedAt : now - 45000,
    lastSetAt: now, restEndAt: now + restTargetS * 1000, restTargetS };
}

export function extend(c: Clock, now: number, extra: number): Clock {
  const restEndAt = extra ? Math.max(now,c.restEndAt) + extra * 1000 : now;
  return {...c,restEndAt,restTargetS: extra ? (now >= c.restEndAt ? extra : c.restTargetS + extra) : 0};
}

export function clockView(c: Clock, now: number) {
  return { remaining: Math.max(0,Math.ceil((c.restEndAt-now)/1000)),
    overtime: Math.max(0,Math.floor((now-c.restEndAt)/1000)),
    elapsed: Math.max(0,Math.floor((now-c.startedAt)/1000)) };
}

export function duration(stamps: number[], closed: number, start = NaN) {
  if (!stamps.length) return null;
  const last = Math.max(...stamps);
  const clamped = closed - last > idle;
  const end = clamped ? last + 60000 : Number.isFinite(closed) ? Math.max(last,closed) : last;
  const first = Math.min(...stamps);
  const measured = Number.isFinite(start) && start <= first && first-start <= idle;
  const minutes = Math.max(1,Math.round((end - (measured ? start : first - 45000)) / 60000));
  return minutes < 1440 ? { minutes, clamped, measured } : null;
}
