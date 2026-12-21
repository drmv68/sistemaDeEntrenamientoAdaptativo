'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mondayOfWeek, todayBogota } from '@/lib/calendar';
import { saveRead } from '@/lib/readCache';
import { pendingCount } from '@/lib/offlineQueue';
import { CACHE_PREFIX } from '@/config/constants';
import { api, account } from '@/lib/apiClient';

type Entry<T> = { savedAt: number; value: T };
const memCache = new Map<string, Entry<unknown>>();
const limit = 40;

function remember<T>(key: string, entry: Entry<T>) {
  memCache.delete(key);
  memCache.set(key, entry);
  if (memCache.size > limit) memCache.delete(memCache.keys().next().value!);
  return entry;
}

function readCached<T>(path: string | null, touch = false): Entry<T> | null {
  if (!path || !account || typeof window === 'undefined') return null;
  const key = account + ':' + path;
  try {
    let entry = memCache.get(key) as Entry<T> | undefined;
    if (!entry) {
      const raw = window.localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // Las sesiones descargadas con el formato anterior siguen disponibles sin señal.
      entry = typeof parsed?.savedAt === 'number' ? (parsed as Entry<T>) : { savedAt: 0, value: parsed };
    }
    if (path.startsWith('/api/session') && (entry.value as { date?: string } | null)?.date !== todayBogota())
      return null;
    if (path === '/api/progress' && !(entry.value as { profile?: unknown } | null)?.profile) return null;
    if (
      path === '/api/plans?agenda' &&
      Array.isArray(entry.value) &&
      (entry.value[0] as { date?: string } | undefined)?.date &&
      mondayOfWeek((entry.value[0] as { date: string }).date) !== mondayOfWeek(todayBogota())
    ) {
      return null;
    }
    return touch ? remember(key, entry) : entry;
  } catch {
    return null;
  }
}

export function cachedData<T>(path: string) {
  return readCached<T>(path)?.value ?? null;
}

function writeCached<T>(path: string, value: T) {
  if (!account || typeof window === 'undefined') return;
  const key = account + ':' + path;
  const entry = remember(key, { savedAt: Date.now(), value });
  try {
    saveRead(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    /* Solo memoria en modo privado. */
  }
}

export function invalidateCachePaths(prefixes: readonly string[], id = account) {
  const acctPrefix = id + ':';
  const matches = (path: string) =>
    prefixes.some((p) => path === p || (p === '/api/session' && path.startsWith('/api/session')));
  for (const key of memCache.keys()) {
    if (key.startsWith(acctPrefix) && matches(key.slice(acctPrefix.length))) memCache.delete(key);
  }
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (
        key.startsWith(CACHE_PREFIX + acctPrefix) &&
        matches(key.slice(CACHE_PREFIX.length + acctPrefix.length))
      ) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    /* Caché no disponible */
  }
}

export function clearAccountCache(id = account) {
  const prefix = id + ':';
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
  staleTimeMs?: number;
}

function initial<T>(path: string | null) {
  const hit = readCached<T>(path);
  return {
    path,
    data: hit?.value ?? (null as T | null),
    loading: Boolean(path && !hit),
    error: null as string | null,
  };
}

export function useApi<T>(path: string | null, opts: UseApiOptions = {}) {
  const catalog =
    path === '/api/plans?exercises' ||
    path?.startsWith('/api/proxy/media?') ||
    path?.startsWith('/api/proxy/wger?');
  const { revalidateOnFocus = true, staleTimeMs = catalog ? 30 * 60_000 : 0 } = opts;
  const [state, setState] = useState(() => initial<T>(path));
  if (state.path !== path) setState(initial<T>(path));
  const abortRef = useRef<AbortController | null>(null);
  const owner = account;
  const load = useCallback(
    async (force = false) => {
      if (!path || owner !== account) return;
      const cached = readCached<T>(path, true);
      const pending = () => path.startsWith('/api/session') && pendingCount() > 0;
      if (cached && (pending() || (!force && staleTimeMs > 0 && Date.now() - cached.savedAt < staleTimeMs)))
        return;
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      return api<T>(path, { signal: ac.signal }).then((res) => {
        if (ac.signal.aborted || account !== owner || (cached && pending())) return;
        if (!res.ok && res.error.code === 'unauthorized') {
          location.replace('/login');
          return;
        }
        if (res.ok) {
          writeCached(path, res.data);
          setState({ path, data: res.data, loading: false, error: null });
        } else if (res.error.code !== 'aborted') {
          setState((s) => (s.path === path ? { ...s, error: res.error.message, loading: false } : s));
        }
      });
    },
    [path, owner, staleTimeMs],
  );

  useEffect(() => {
    if (!path) return;
    void load();
    let lastFocus = 0;
    const onFocus = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFocus > 500) {
        lastFocus = Date.now();
        void load();
      }
    };
    if (revalidateOnFocus) window.addEventListener('focus', onFocus);
    if (revalidateOnFocus && path.startsWith('/api/session'))
      document.addEventListener('visibilitychange', onFocus);
    return () => {
      abortRef.current?.abort();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [path, revalidateOnFocus, load]);

  const mutate = useCallback(
    (updater: T | ((prev: T | null) => T | null)) => {
      if (!path || owner !== account) return;
      abortRef.current?.abort();
      const prev = readCached<T>(path)?.value ?? state.data;
      const next = typeof updater === 'function' ? (updater as (p: T | null) => T | null)(prev) : updater;
      if (next !== null) writeCached(path, next);
      setState({ path, data: next, loading: false, error: null });
    },
    [path, owner, state.data],
  );
  const refetch = useCallback(() => load(true), [load]);
  return { ...state, mutate, refetch };
}
