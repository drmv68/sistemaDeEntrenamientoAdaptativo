'use client';
import { QUEUE_KEY } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

export interface QueuedMutation {
  id: string;
  url: string;
  method: 'PATCH' | 'POST';
  body: unknown;
  created_at: string;
}

const TRANSIENT_CODES = new Set(['network', 'timeout', 'http_500', 'http_502', 'http_503', 'http_504']);

function readQueue(): QueuedMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY + ':' + account);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedMutation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUEUE_KEY + ':' + account, JSON.stringify(items));
  } catch {
    // Silencioso si localStorage está lleno o bloqueado
  }
}

export function pendingCount(): number {
  return readQueue().length;
}

export function enqueue(item: Omit<QueuedMutation, 'created_at'>): number {
  const current = readQueue();
  if (current.some((q) => q.id === item.id)) return current.length;
  const next: QueuedMutation[] = [...current, { ...item, created_at: new Date().toISOString() }];
  writeQueue(next);
  return next.length;
}

let flushing: Promise<{ sent: number; remaining: number }> | null = null;

export async function flush(): Promise<{ sent: number; remaining: number }> {
  if (flushing) return flushing;

  flushing = (async () => {
    let queue = readQueue();
    let sent = 0;

    while (queue.length > 0) {
      const head = queue[0]!;
      const res = await api<unknown>(head.url, {
        method: head.method,
        body: JSON.stringify(head.body),
      });

      if (!res.ok && TRANSIENT_CODES.has(res.error.code)) {
        break;
      }

      // Éxito o error permanente (ej. edit_locked): sacamos de la cola para no atascar
      queue = queue.slice(1);
      writeQueue(queue);
      if (res.ok) sent += 1;
    }

    return { sent, remaining: queue.length };
  })().finally(() => {
    flushing = null;
  });

  return flushing;
}

export function initOfflineSync(onFlushed?: (res: { sent: number; remaining: number }) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const tryFlush = () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (readQueue().length === 0) return;
    void flush().then((res) => {
      if (res.sent > 0) onFlushed?.(res);
    });
  };

  const onVisible = () => {
    if (document.visibilityState === 'visible') tryFlush();
  };

  window.addEventListener('online', tryFlush);
  document.addEventListener('visibilitychange', onVisible);
  tryFlush();

  return () => {
    window.removeEventListener('online', tryFlush);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
