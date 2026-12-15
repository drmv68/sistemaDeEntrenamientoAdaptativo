'use client';
import { QUEUE_KEY } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

interface Mutation {
  id: string;
  url: string;
  method: 'PATCH' | 'POST';
  body: unknown;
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
    if (value !== null && window.localStorage.getItem(key) === value) window.localStorage.removeItem(key);
  }
}
function review(key: string, raw: string, reason: string) {
  // Primero guardar el original. Si falta espacio, se conserva la entrada pendiente.
  window.localStorage.setItem('gym.review:' + key, JSON.stringify({ raw, reason }));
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
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = onlyReview ? 'revisados.json' : 'pendientes.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let sequence = 0;
export function enqueue(item: Mutation) {
  if (!account) throw Error('Inicia sesión antes de guardar.');
  const key = prefix() + Date.now() + '-' + String(sequence++).padStart(8, '0') + '-' + item.id;
  window.localStorage.setItem(key, JSON.stringify(item));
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
        if (!['/api/session', '/api/progress'].includes(item.url) || item.method !== 'PATCH') throw Error();
      } catch {
        review(key, raw, 'Formato no válido');
        reviewed++;
        continue;
      }
      const res = await api(item.url, { method: item.method, body: JSON.stringify(item.body) });
      if (owner !== account) return result({ error: 'Cambió la cuenta.' });
      if (!res.ok) {
        const { status, message, code } = res.error;
        if (status === 401)
          return result({ login: true, error: 'Vuelve a iniciar sesión. Tus pendientes se conservan.' });
        if ([400, 403, 404, 409].includes(status ?? 0)) {
          review(key, raw, code + ' · ' + message);
          reviewed++;
          continue;
        }
        return result({ retry: true, error: message });
      }
      window.localStorage.removeItem(key);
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
    if (navigator.onLine && pendingCount()) void flush().then((res) => listeners.forEach((fn) => fn(res)));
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
