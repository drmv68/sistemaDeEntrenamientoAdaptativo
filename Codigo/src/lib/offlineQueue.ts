'use client';
import { savePending, startReadCache } from './readCache';
import type { WatchEvent } from '@/types/contracts';
import { sessionKey } from '@/engines/WatchSyncEngine';
import { QUEUE_KEY } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

interface Mutation {
  id: string;
  url: string;
  method: 'PATCH' | 'POST';
  body: unknown;
  conflicts?: number;
}
interface SyncResult {
  sent: number;
  retry?: boolean;
  reviewed?: number;
  login?: boolean;
  remaining: number;
  error?: string;
}
const prefix = () => QUEUE_KEY + ':' + account + ':';
function keys() {
  try {
    return Object.keys(window.localStorage)
      .filter((k) => k.startsWith(prefix()))
      .sort();
  } catch {
    return [];
  }
}
export function pendingCount() {
  return keys().length;
}
function reviewKeys() {
  const scope = 'gym.review:' + prefix();
  return account ? Object.keys(window.localStorage).filter((key) => key.startsWith(scope)) : [];
}
export function reviewCount() {
  try {
    return reviewKeys().length;
  } catch {
    return 0;
  }
}
// Limitar la acción a los registros visibles antes de confirmar, aunque otra pestaña escriba.
export async function clearReviewed(confirmRemoval: (count: number) => boolean | Promise<boolean>) {
  const owner = account;
  const snapshot = reviewKeys().map((key) => [key, window.localStorage.getItem(key)] as const);
  if (!snapshot.length || !(await confirmRemoval(snapshot.length)) || owner !== account) return;
  for (const [key, value] of snapshot) {
    if (value !== null && window.localStorage.getItem(key) === value)
      window.localStorage.removeItem(key);
  }
}
function review(key: string, raw: string, reason: string) {
  // Primero guardar el original. Si falta espacio, se conserva la entrada pendiente.
  savePending('gym.review:' + key, JSON.stringify({ raw, reason, savedAt: Date.now() }));
  window.localStorage.removeItem(key);
}
export function exportQueue(onlyReview = false) {
  const selected = onlyReview ? reviewKeys() : [...keys(), ...reviewKeys()];
  return selected.sort().map((k) => {
    const stored = window.localStorage.getItem(k)!;
    try {
      const value = JSON.parse(stored);
      if (value?.raw) return { item: JSON.parse(value.raw), reason: value.reason };
      return value;
    } catch {
      return { original: stored };
    }
  });
}
export function downloadPending() {
  download(false);
}
export function downloadReviewed() {
  download(true);
}
function download(onlyReview: boolean) {
  const body = exportQueue(onlyReview);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = onlyReview ? 'revisados.json' : 'pendientes.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type Receipt = Pick<WatchEvent, 'session_id' | 'event_id' | 'device_id'> & { ok: boolean };
const confirmations = new Set<(r: Receipt) => void>();
export function onWatchReceipt(fn: (r: Receipt) => void) {
  confirmations.add(fn);
  return () => {
    confirmations.delete(fn);
  };
}

function eventOf(item: Mutation): WatchEvent | undefined {
  return item.url === '/api/watch' ? (item.body as { event?: WatchEvent })?.event : undefined;
}
function notifyWatch(item: Mutation, ok: boolean) {
  const ev = eventOf(item);
  if (!ev) return;
  const { session_id, event_id, device_id } = ev;
  confirmations.forEach((fn) => fn({ session_id, event_id, device_id, ok }));
}

export function enqueueWatch(events: readonly WatchEvent[], owner: string) {
  if (!account || owner !== account) throw Error('La cuenta cambió.');
  for (const event of events) {
    if (
      !event?.event_id ||
      !event.device_id ||
      sessionKey(decodeURIComponent(owner), event) !== event.session_id
    )
      continue;
    const item: Mutation = {
      id: event.event_id,
      url: '/api/watch',
      method: 'PATCH',
      body: { action: 'event', event },
    };
    const sameEvent = (raw: string | null) => {
      try {
        const stored = JSON.parse(raw ?? 'null');
        if (!stored) return false;
        delete stored.conflicts;
        return JSON.stringify(stored) === JSON.stringify(item);
      } catch {
        return false;
      }
    };
    if (keys().some((k) => sameEvent(window.localStorage.getItem(k)))) continue;
    if (reviewKeys().some((k) => sameEvent(JSON.parse(window.localStorage.getItem(k) ?? '{}')?.raw))) {
      notifyWatch(item, false);
      continue;
    }
    enqueue(item);
  }
  return pendingCount();
}

function blocksClose(item: Mutation) {
  const ev = eventOf(item);
  const current = ev ?? (item.body as { action: string; run_id: string; date: string; day_key: string });
  if ((ev?.type ?? ('action' in current ? current.action : '')) !== 'close') return false;
  return reviewKeys().some((k) => {
    const saved: Mutation = JSON.parse(JSON.parse(window.localStorage.getItem(k) ?? '{}').raw ?? '{}');
    const body =
      eventOf(saved) ??
      (saved.body as { action: string; run_id: string; date: string; day_key: string });
    return (
      body &&
      body.run_id === current.run_id &&
      body.date === current.date &&
      body.day_key === current.day_key &&
      ['set', 'swap', 'switch_equipment', 'undo'].includes('action' in body ? body.action : body.type)
    );
  });
}

export function enqueue(item: Mutation) {
  if (!account) throw Error('Inicia sesión antes de guardar.');
  const scope = prefix();
  const last = keys().reduce((max, k) => {
    const n = Number(k.slice(scope.length).split('-')[0]);
    return Number.isSafeInteger(n) ? Math.max(max, n) : max;
  }, 0);
  const key =
    scope +
    String(Math.max(Date.now(), last + 1)).padStart(13, '0') +
    '-' +
    item.id +
    '-' +
    (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-'));
  savePending(key, JSON.stringify(item));
  return pendingCount();
}
let flushing: Promise<SyncResult> | null = null;
async function drain(owner: string): Promise<SyncResult> {
  let sent = 0,
    reviewed = 0;
  const result = (extra: Partial<SyncResult> = {}) => ({
    sent,
    reviewed,
    remaining: pendingCount(),
    ...extra,
  });
  try {
    for (let key = keys()[0]; key; key = keys()[0]) {
      if (owner !== account) return result({ error: 'Cambió la cuenta.' });
      const raw = window.localStorage.getItem(key);
      if (raw === null) continue;
      let item: Mutation;
      try {
        item = JSON.parse(raw);
        if (
          !['/api/session', '/api/progress', '/api/watch'].includes(item.url) ||
          item.method !== 'PATCH'
        )
          throw Error();
      } catch {
        review(key, raw, 'Formato no válido');
        reviewed++;
        continue;
      }
      if (blocksClose(item)) {
        review(key, raw, 'incomplete · Revisa las series pendientes y vuelve a cerrar el turno.');
        notifyWatch(item, false);
        reviewed++;
        continue;
      }
      const first = eventOf(item);
      if (first?.type === 'set' && first.set && !first.set.revision) {
        const group = [{ key, item, event: first }];
        for (const otherKey of keys().slice(1, 20)) {
          let other: Mutation;
          try {
            other = JSON.parse(window.localStorage.getItem(otherKey) ?? 'null');
          } catch {
            break;
          }
          if (!other || other.method !== 'PATCH') break;
          const ev = eventOf(other);
          if (
            ev?.type !== 'set' ||
            ev.session_id !== first.session_id ||
            ev.device_id !== first.device_id ||
            !ev.set ||
            group.some((row) => row.event.event_id === ev.event_id) ||
            ev.set.revision ||
            ev.set.ex_id !== first.set.ex_id ||
            ev.set.set_idx !== first.set.set_idx + group.length
          )
            break;
          group.push({ key: otherKey, item: other, event: ev });
        }
        if (group.length > 1) {
          const batch = await api<{ receipts: Receipt[] }>('/api/watch', {
            method: 'POST',
            body: JSON.stringify({ action: 'events', events: group.map((row) => row.event) }),
          });
          if (owner !== account) return result({ error: 'Cambió la cuenta.' });
          if (!batch.ok && (!batch.error.status || batch.error.status >= 500))
            return result({ retry: true, error: batch.error.message });
          if (batch.ok && Array.isArray(batch.data?.receipts)) {
            for (const row of group) {
              const receipt = batch.data.receipts.find(
                (r) =>
                  r.event_id === row.event.event_id &&
                  r.session_id === row.event.session_id &&
                  r.device_id === row.event.device_id,
              );
              if (receipt?.ok) {
                window.localStorage.removeItem(row.key);
                notifyWatch(row.item, true);
                sent++;
              }
            }
            if (window.localStorage.getItem(key) === null) continue;
          }
        }
      }
      const res = await api<Receipt>(item.url, { method: item.method, body: JSON.stringify(item.body) });
      if (owner !== account) return result({ error: 'Cambió la cuenta.' });
      if (!res.ok) {
        const { status, message, code } = res.error;
        if (status === 401)
          return result({ login: true, error: 'Vuelve a iniciar sesión. Tus pendientes se conservan.' });
        if (status === 409 && code === 'conflict' && (item.conflicts ?? 0) < 2) {
          savePending(key, JSON.stringify({ ...item, conflicts: (item.conflicts ?? 0) + 1 }));
          return result({ retry: true, error: message });
        }
        if ([400, 403, 404, 409].includes(status ?? 0)) {
          review(key, raw, code + ' · ' + message);
          notifyWatch(item, false);
          reviewed++;
          continue;
        }
        return result({ retry: true, error: message });
      }
      const ev = eventOf(item);
      if (
        ev &&
        (res.data?.event_id !== ev.event_id ||
          res.data?.device_id !== ev.device_id ||
          res.data?.session_id !== ev.session_id)
      )
        return result({ retry: true, error: 'Esperando confirmación del registro.' });
      window.localStorage.removeItem(key);
      notifyWatch(item, true);
      sent++;
    }
    return result(reviewed ? { error: 'Hay registros por revisar en Hoy.' } : {});
  } catch {
    return result({ error: 'Revisa el almacenamiento del dispositivo.' });
  }
}
let retryDelay = 5000;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(result: SyncResult) => void>();
function retryLater() {
  if (retryTimer || !listeners.size) return;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    if (navigator.onLine && pendingCount())
      void flush().then((res) => listeners.forEach((fn) => fn(res)));
  }, retryDelay);
  retryDelay = Math.min(60000, retryDelay * 2);
}
export function flush() {
  if (!flushing) {
    const owner = account;
    const run = () => drain(owner);
    const locks = typeof navigator !== 'undefined' && navigator.locks;
    flushing = (locks ? locks.request(prefix(), run) : run())
      .then((res) => {
        if (res.login && typeof window !== 'undefined') window.location?.replace('/login');
        if (res.retry) retryLater();
        else {
          clearTimeout(retryTimer);
          retryTimer = undefined;
          retryDelay = 5000;
        }
        return res;
      })
      .finally(() => {
        flushing = null;
      });
  }
  return flushing;
}
export function initOfflineSync(onFlushed: (res: SyncResult) => void) {
  startReadCache();
  listeners.add(onFlushed);
  const tryFlush = () => {
    if (navigator.onLine && pendingCount()) void flush().then(onFlushed);
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') tryFlush();
  };
  window.addEventListener('online', tryFlush);
  document.addEventListener('visibilitychange', onVisible);
  tryFlush();
  return () => {
    listeners.delete(onFlushed);
    if (!listeners.size) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
      retryDelay = 5000;
    }
    window.removeEventListener('online', tryFlush);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

// Mostrar un único conflicto a la vez. La clave y el contenido identifican la copia confirmada.
export function nextNotice() {
  try {
    const keys = reviewKeys().sort();
    const key = keys[0];
    if (!key) return null;
    const raw = window.localStorage.getItem(key);
    let reason = 'No se pudo leer el registro guardado en este dispositivo.';
    let label = 'Registro';
    let old = false;
    try {
      const stored = JSON.parse(raw ?? '{}');
      old = Number.isFinite(stored.savedAt) && Date.now() - stored.savedAt >= 30 * 86400000;
      const [code = '', ...parts] = String(stored.reason ?? '').split(' · ');
      const message = parts.join(' · ');
      if (message && !['validation_error', 'invalid_response', 'server_error'].includes(code))
        reason = message;
      else if (code === 'validation_error') reason = 'Falta un dato o está fuera del rango permitido.';
      const rawBody = JSON.parse(stored.raw).body;
      const body = rawBody?.event ? { ...rawBody.event, action: rawBody.event.type } : rawBody;
      if (body?.action === 'set') label = 'Serie ' + body.set?.set_idx;
      if (body?.action === 'warmup') label = 'Calentamiento';
      if (body?.action === 'close') label = 'Cierre del turno';
      if (body?.action === 'checkin') label = 'Evaluación inicial';
      if (body?.body_kg) label = 'Peso corporal';
      if (body?.date) label += ' del ' + body.date;
    } catch {
      /* Mantener respaldo incluso si el formato es antiguo. */
    }
    return {
      key,
      raw,
      count: keys.length,
      message:
        label +
        ' sin guardar. ' +
        reason +
        (old ? ' Lleva 30 días o más pendiente. Guarda una copia antes de descartarlo.' : ''),
    };
  } catch {
    return null;
  }
}
export function discardNotice(notice: NonNullable<ReturnType<typeof nextNotice>>) {
  if (reviewKeys().includes(notice.key) && window.localStorage.getItem(notice.key) === notice.raw)
    window.localStorage.removeItem(notice.key);
}
