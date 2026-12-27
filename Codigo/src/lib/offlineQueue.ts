'use client';
import { savePending, startReadCache } from './readCache';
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
// El índice solo acelera altas sucesivas. La fuente de verdad para sincronizar siempre es el disco.
type Cursor = { storage: Storage; scope: string; size: number; count: number; last: number };
let cursor: Cursor | undefined;
let reviewVersion = 0;
function storageChanged(event: StorageEvent) {
  if (!event.key || event.key.startsWith(prefix())) cursor = undefined;
  if (!event.key || event.key.startsWith('gym.review:' + prefix())) reviewVersion++;
}
function queueCursor() {
  const storage = window.localStorage, scope = prefix();
  if (cursor?.storage === storage && cursor.scope === scope && cursor.size === storage.length)
    return cursor;
  let count = 0, last = 0;
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(scope)) continue;
    count++;
    const stamp = Number(key.slice(scope.length).split('-')[0]);
    if (Number.isSafeInteger(stamp)) last = Math.max(last, stamp);
  }
  return cursor = { storage, scope, size:storage.length, count, last };
}
export function pendingCount() {
  try {
    return account ? queueCursor().count : 0;
  } catch {
    return 0;
  }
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
  reviewVersion++;
  for (const [key, value] of snapshot) {
    if (value !== null && window.localStorage.getItem(key) === value)
      window.localStorage.removeItem(key);
  }
}
function review(key: string, raw: string, reason: string) {
  // Primero guardar el original. Si falta espacio, se conserva la entrada pendiente.
  savePending('gym.review:' + key, JSON.stringify({ raw, reason, savedAt: Date.now() }));
  window.localStorage.removeItem(key);
  cursor = undefined;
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
type ArchivedEvent = {type:string; date:string; run_id:string; day_key:string};
function eventOf(item: Mutation): ArchivedEvent | undefined {
  return item.url === '/api/watch' ? (item.body as { event?: ArchivedEvent })?.event : undefined;
}
function reviewScope(item: Mutation) {
  const body = eventOf(item) ?? item.body;
  if (!body || typeof body !== 'object') return;
  const {run_id, date, day_key, action, type} = body as Partial<ArchivedEvent> & { action?: string };
  return { key:JSON.stringify([run_id, date, day_key]), action:action ?? type };
}
function indexReview(blocked:Set<string>, item:Mutation) {
  const scope = reviewScope(item);
  if (scope?.action && ['set','swap','switch_equipment','undo'].includes(scope.action))
    blocked.add(scope.key);
}
function reviewIndex() {
  const blocked = new Set<string>();
  for (const key of reviewKeys()) {
    try {
      const stored = JSON.parse(window.localStorage.getItem(key) ?? '{}');
      indexReview(blocked, JSON.parse(stored.raw));
    } catch {
      // Un aviso ilegible se conserva y no impide sincronizar las demás jornadas.
    }
  }
  return blocked;
}

export function enqueue(item: Mutation) {
  if (!account) throw Error('Inicia sesión antes de guardar.');
  const current = queueCursor();
  const stamp = Math.max(Date.now(), current.last + 1);
  const key =
    current.scope +
    String(stamp).padStart(13, '0') +
    '-' +
    item.id +
    '-' +
    (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-'));
  savePending(key, JSON.stringify(item));
  current.last = stamp;
  current.size = current.storage.length;
  return ++current.count;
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
    if (owner !== account || !owner) return result({ error: 'Cambió la cuenta.' });
    let blocked = reviewIndex();
    let version = reviewVersion;
    // Un ordenamiento por lote. Las altas durante un envío se leen en la siguiente vuelta.
    for (let batch = keys(); batch.length; batch = keys()) {
      for (const key of batch) {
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
        if (version !== reviewVersion) {
          blocked = reviewIndex();
          version = reviewVersion;
        }
        const scope = reviewScope(item);
        if (scope?.action === 'close' && blocked.has(scope.key)) {
          review(key, raw, 'incomplete · Revisa las series pendientes y vuelve a cerrar el turno.');

          reviewed++;
          continue;
        }
        if (eventOf(item)) {
          indexReview(blocked, item);
          review(key,raw,'Reloj anterior · Comprueba este registro antes de cerrar.');
          reviewed++;
          continue;
        }
        const res = await api<unknown>(item.url, { method: item.method, body: JSON.stringify(item.body) });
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
            indexReview(blocked, item);
            review(key, raw, code + ' · ' + message);

            reviewed++;
            continue;
          }
          return result({ retry: true, error: message });
        }
        window.localStorage.removeItem(key);
        cursor = undefined;
        sent++;
      }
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
  cursor = undefined;
  window.addEventListener('storage', storageChanged);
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
    window.removeEventListener('storage', storageChanged);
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
      if (body?.action === 'set' || body?.action === 'add_missing') label = 'Serie ' + body.set?.set_idx;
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
  reviewVersion++;
  if (reviewKeys().includes(notice.key) && window.localStorage.getItem(notice.key) === notice.raw)
    window.localStorage.removeItem(notice.key);
}
