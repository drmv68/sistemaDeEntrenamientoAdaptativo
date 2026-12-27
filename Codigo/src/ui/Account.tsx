'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { accountTone, scheduledTone, type Tone } from '@/lib/tone';
import { readPref, writePref } from '@/lib/clientPrefs';
import { readGeoPref } from '@/lib/greeting';
import { CACHE_PREFIX } from '@/config/constants';
import { useSyncExternalStore } from 'react';
import { account, subscribeAccount, setAccount } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import { clearAccountCache } from '@/ui/hooks/useApi';
import type { Sex } from '@/types/contracts';
import { PortalTheme } from '@/ui/disclosure/PortalTheme';
import { ConfirmSheet, type Ask } from '@/ui/primitives/ConfirmSheet';
import { Skeleton } from '@/ui/primitives/Skeleton';

export const UI_EVENTS = {
  geoUpdated: 'gym:geo-updated',
  openWarmup: 'gym:open-warmup',
  openWatch: 'gym:open-watch',
  profileUpdated: 'gym:profile-updated',
  goalUpdated: 'gym:goal-updated',
} as const;

interface AccountCtx {
  id: string;
  rawId: string;
  name: string;
  sex: Sex;
  admin: boolean;
  tone: Tone;
  light: boolean;
  changeTone: (t: Tone) => boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  keepScreen: boolean;
  toggleKeepScreen: () => void;
  screenHint: string;
}

const Context = createContext<AccountCtx>({
  id: '',
  rawId: '',
  name: '',
  sex: 'M',
  admin: false,
  tone: 'dark',
  light: false,
  changeTone: () => false,
  drawerOpen: false,
  setDrawerOpen: () => {},
  keepScreen: false,
  toggleKeepScreen: () => {},
  screenHint: '',
});

export const useAccount = () => useContext(Context);

export function Account({
  id,
  rawId,
  name,
  sex,
  admin,
  children,
}: {
  id: string;
  rawId: string;
  name: string;
  sex: Sex;
  admin: boolean;
  children: ReactNode;
}) {
  const ready = useSyncExternalStore(
    subscribeAccount,
    () => account,
    () => '',
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [keepScreen, setKeepScreen] = useState(false);
  const [screenHint, setScreenHint] = useState('');

  const key = 'gym.tone:' + id;
  const [tone, setTone] = useState(() => accountTone(readPref(key), sex));
  const [daylight, setDaylight] = useState(false);
  const light = tone === 'light' || (tone === 'auto' && daylight);
  useEffect(() => {
    if (tone !== 'auto') return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const geo = readGeoPref(id);
      const state = scheduledTone(new Date(), geo.enabled ? geo.timeZone : undefined);
      setDaylight(state.light);
      timer = window.setTimeout(refresh, state.delay);
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener(UI_EVENTS.geoUpdated, refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener(UI_EVENTS.geoUpdated, refresh);
    };
  }, [id, tone]);
  useEffect(() => {
    document.documentElement.dataset.profile = sex;
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    const meta = document.querySelector('meta[name="theme-color"]');
    const prev = meta?.getAttribute('content');
    meta?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    return () => {
      delete document.documentElement.dataset.profile;
      delete document.documentElement.dataset.theme;
      if (prev) meta?.setAttribute('content', prev);
    };
  }, [light, sex]);

  useEffect(() => {
    if (!keepScreen) return;
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    const acquire = async () => {
      if (document.hidden || (lock && !lock.released)) return;
      try {
        const current = await navigator.wakeLock.request('screen');
        if (disposed) await current.release();
        else lock = current;
      } catch {
        setKeepScreen(false);
        setScreenHint('Pantalla activa no disponible en este dispositivo.');
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [keepScreen]);

  useEffect(() => {
    setAccount(id);
    if ('serviceWorker' in navigator) {
      if (process.env.NODE_ENV !== 'production') {
        void navigator.serviceWorker
          .getRegistrations()
          .then((regs) =>
            Promise.all(
              regs
                .filter((r) =>
                  [r.active, r.waiting, r.installing].some(
                    (w) => w && new URL(w.scriptURL).pathname === '/sw.js',
                  ),
                )
                .map((r) => r.unregister()),
            ),
          )
          .catch(() => {});
      } else if (navigator.onLine) {
        void navigator.serviceWorker
          .register('/sw.js?build=' + encodeURIComponent(process.env.NEXT_PUBLIC_SHELL_BUILD!), {
            updateViaCache: 'none',
          })
          .catch(() => {});
      }
    }
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', onShow);
    const reload = (event: StorageEvent) => {
      if (event.key === 'gym.account' && event.newValue !== id) location.reload();
    };
    try {
      localStorage.setItem('gym.account', id);
      localStorage.setItem('gym.sex', sex);
      localStorage.setItem('gym.name', name);
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(CACHE_PREFIX + '/')) localStorage.removeItem(key);
      }
    } catch {
      /* El modo privado puede denegar almacenamiento. */
    }
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('storage', reload);
    };
  }, [id, name, sex]);

  return (
    <Context.Provider
      value={{
        id,
        rawId,
        name,
        sex,
        admin,
        tone,
        light,
        changeTone: (choice) => {
          setTone(choice);
          return writePref(key, choice);
        },
        drawerOpen,
        setDrawerOpen,
        keepScreen,
        toggleKeepScreen: () => {
          setScreenHint('');
          setKeepScreen((v) => !v);
        },
        screenHint,
      }}
    >
      {ready === id ? (
        <PortalTheme.Provider value={sex}>
          <ConfirmSheet key={id}>{children}</ConfirmSheet>
        </PortalTheme.Provider>
      ) : (
        <div className="mx-auto max-w-md space-y-4 px-4 pt-5" role="status" aria-label="Cargando tu cuenta">
          <Skeleton className="h-14" />
          <Skeleton className="h-12" />
          <Skeleton className="h-48" />
        </div>
      )}
    </Context.Provider>
  );
}

export async function logoutAccount(id: string, ask: Ask): Promise<string | null> {
  if (
    pendingCount() &&
    !(await ask({
      title: '¿Cerrar sesión?',
      message: 'Hay datos por sincronizar. Se conservarán en este dispositivo para esta cuenta.',
      accept: 'Salir',
    }))
  ) {
    return null;
  }
  try {
    const res = await fetch('/api/auth', { method: 'DELETE' });
    if (!res.ok) throw Error();
  } catch {
    return 'Sin conexión. Vuelve a intentar cerrar sesión.';
  }
  try {
    clearAccountCache(id);
    setAccount('');
    localStorage.removeItem('gym.name');
    localStorage.removeItem('gym.sex');
    localStorage.removeItem('gym.account');
    delete document.documentElement.dataset.theme;
  } finally {
    location.replace('/login');
  }
  return null;
}
