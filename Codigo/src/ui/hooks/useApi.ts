'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { todayBogota } from '@/lib/calendar';
import { pendingCount } from '@/lib/offlineQueue';
import { CACHE_PREFIX } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

const memCache = new Map<string, unknown>();

function readCached<T>(key: string): T | null {
  if (memCache.has(key)) return memCache.get(key) as T;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCached<T>(key: string, value: T): void {
  memCache.set(key, value);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Silencioso si localStorage no está disponible
  }
}

export function clearAccountCache() {
  const prefix = account + ':';
  for (const key of memCache.keys()) if (key.startsWith(prefix)) memCache.delete(key);
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(CACHE_PREFIX + prefix)) window.localStorage.removeItem(key);
    }
  } catch {
    /* Caché no disponible */
  }
}

export interface UseApiOptions {
  revalidateOnFocus?: boolean;
}

export function useApi<T>(path: string | null, opts: UseApiOptions = {}) {
  const { revalidateOnFocus = true } = opts;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!path) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const key = account + ':' + path;
    const value = account ? readCached<T>(key) : null;
    const cached =
      path.startsWith('/api/session') && (value as { date?: string } | null)?.date !== todayBogota()
        ? null
        : value;
    if (cached !== null) {
      setData(cached);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }

    if (cached && pendingCount() && path.startsWith('/api/session')) return;
    const res = await api<T>(path, { signal: ac.signal });
    if (ac.signal.aborted) return;
    if (res.ok && cached && pendingCount() && path.startsWith('/api/session')) return;

    if (!res.ok && res.error.code === 'unauthorized') {
      location.replace('/login');
      return;
    }
    if (res.ok) {
      if (account) writeCached(key, res.data);
      setData(res.data);
      setError(null);
    } else if (res.error.code !== 'aborted') {
      setError(res.error.message);
    }
    setLoading(false);
  }, [path]);

  useEffect(() => {
    if (!path) return;
    const id = window.setTimeout(() => {
      void load();
    }, 0);
    return () => {
      window.clearTimeout(id);
      abortRef.current?.abort();
    };
  }, [path, load]);

  useEffect(() => {
    if (!revalidateOnFocus || !path) return;
    const onFocus = () => {
      if (document.visibilityState === 'visible') void load();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [path, revalidateOnFocus, load]);

  const mutate = useCallback(
    (updater: T | ((prev: T | null) => T | null)) => {
      setData((prev) => {
        const next = typeof updater === 'function' ? (updater as (p: T | null) => T | null)(prev) : updater;
        if (account && path && next !== null) writeCached(account + ':' + path, next);
        return next;
      });
    },
    [path],
  );

  return { data, loading, error, mutate, refetch: load };
}
