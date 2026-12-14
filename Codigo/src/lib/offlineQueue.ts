'use client';
import { QUEUE_KEY } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

interface Mutation {
  id: string;
  url: string;
  method: 'PATCH' | 'POST';
  body: unknown;
}
interface SyncResult { sent:number; remaining:number; error?:string }
const prefix = () => QUEUE_KEY + ':' + account + ':';
function keys() {
  try {
    return Object.keys(window.localStorage).filter(k => k.startsWith(prefix())).sort();
  } catch { return []; }
}
export function pendingCount() { return keys().length; }
let sequence = 0;
export function enqueue(item: Mutation) {
  if (!account) throw Error('Inicia sesión antes de guardar.');
  const key = prefix() + Date.now() + '-' + String(sequence++).padStart(8,'0') + '-' + item.id;
  window.localStorage.setItem(key, JSON.stringify(item));
  return pendingCount();
}
let flushing: Promise<SyncResult> | null = null;
async function drain(): Promise<SyncResult> {
  let sent = 0;
  try {
    for (let key = keys()[0]; key; key = keys()[0]) {
      const item = JSON.parse(window.localStorage.getItem(key)!) as Mutation;
      if (!['/api/session','/api/progress'].includes(item.url) || item.method !== 'PATCH') {
        throw Error();
      }
      const res = await api(item.url, { method:item.method, body: JSON.stringify(item.body) });
      if (!res.ok) return { sent, remaining:pendingCount(), error:res.error.message };
      // Cada operación tiene su propia clave. No borrar las añadidas durante el envío.
      window.localStorage.removeItem(key);
      sent++;
    }
    return { sent, remaining:0 };
  } catch {
    return { sent, remaining:pendingCount(), error:'Revisa el almacenamiento del dispositivo.' };
  }
}
export function flush() {
  if (!flushing) {
    const locks = typeof navigator !== 'undefined' && navigator.locks;
    flushing = (locks ? locks.request(prefix(), drain) : drain()).finally(() => { flushing = null; });
  }
  return flushing;
}
export function initOfflineSync(onFlushed: (res:SyncResult) => void) {
  const tryFlush = () => {
    if (navigator.onLine && pendingCount()) void flush().then(onFlushed);
  };
  const onVisible = () => { if (document.visibilityState === 'visible') tryFlush(); };
  window.addEventListener('online',tryFlush);
  document.addEventListener('visibilitychange',onVisible);
  tryFlush();
  return () => {
    window.removeEventListener('online',tryFlush);
    document.removeEventListener('visibilitychange',onVisible);
  };
}
