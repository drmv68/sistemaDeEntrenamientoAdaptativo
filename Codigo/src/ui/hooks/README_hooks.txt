MODULO: ui/hooks/ — F2 (useApi en F6)
useDevice.ts: {canHover} = matchMedia('(hover:hover) and (pointer:fine)'), escucha cambios, limpia.
useHaptics.ts: vibrate(ms=15) seguro (si existe navigator.vibrate); patrones: tap 10, done 15, timerEnd [40,60,40].
useTimer.ts: start(seconds), add(15), skip(), {remaining, running}; usa timestamp fin (Date.now) no contador,
  para sobrevivir a pantalla bloqueada; interval 250 ms; al llegar a 0 → onEnd (vibra). Limpia al desmontar.
useApi.ts: useApi<T>(path, {revalidateOnFocus=true}) → {data, error, loading, mutate(updater), refetch}.
  Cache en memoria (Map por path) + localStorage (CACHE_PREFIX) para mostrar dato viejo al instante
  (stale-while-revalidate). Aborta al desmontar. Mutaciones optimistas via mutate + offlineQueue.
