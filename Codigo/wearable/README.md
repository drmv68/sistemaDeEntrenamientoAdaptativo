# Compañeros Smartwatch (Apple Watch · Wear OS · Capacitor)

Este directorio prepara el cascarón nativo sin duplicar la lógica de `Codigo/src/`: la PWA de Vercel sigue siendo el cerebro y el reloj actúa como **pantalla viva controlada** por Bluetooth local (`WCSession` / `Wearable Data Layer`) y en línea (`Supabase Realtime`).

## 1. Contrato compartido (`WatchSessionSnapshot` y `WatchEvent`)
- **Snapshot web -> reloj (`GET /api/watch` y `WatchBridgeClient.publishSnapshot`):** incluye `rev`, `warmup`, `daily_mode`, `exercises[]` (con `target_kg`, `target_reps`, `rest_s`, `reason_simple`, `tempo_hint`, `prev_label`, `ramps`, `substitutes`, `done`).
- **Eventos reloj -> web (`POST /api/watch` acción `events`):** `set` (con UUID idempotente, `hr_avg`, `hr_peak`, `source: 'watch'`), `undo`, `warmup`, `swap`, `close`.
- **Regla anti-conflictos:** si la web actualiza `rev + 1`, el reloj preserva `done[]` ya capturados localmente y solo refresca metas futuras, descansos o calentamiento.

## 2. Apple Watch (Prioridad 1 · `apple-watch/GYMWatchView.swift`)
1. Inicializa Capacitor en una carpeta móvil con `wearable/capacitor.config.json` apuntando a tu URL de producción en Vercel.
2. En Xcode añade un target **watchOS App** usando `GYMWatchView.swift` y activa:
   - `HealthKit` (Workout Sessions para mantener pantalla activa y capturar BPM real).
   - `WatchConnectivity` (`WCSession`) para puente Bluetooth local sin Internet (`sendMessage`, `updateApplicationContext`, `transferUserInfo`).
3. Expón el plugin JS `WatchBridge` (`updateContext`, `sendMessage`, `watchEvent`) hacia `src/lib/watchBridge.ts`.

## 3. Samsung Galaxy Watch / Wear OS (`wear-os/GymWearScreen.kt`)
1. Añade el módulo `:wear` dentro de `android/` con el mismo `applicationId` y firma que la app móvil.
2. Usa `MessageClient` (tiempo real) y `DataClient` (cola garantizada) mapeando exactamente el JSON de `WatchSessionSnapshot` y `WatchEvent`.

## 4. Garmin / COROS / Watchletic (cero instalación nativa)
Usa directamente **Reloj → Exportar / Importar** en la web (`/api/watch?format=fit` o formato **Intervals.icu**).
