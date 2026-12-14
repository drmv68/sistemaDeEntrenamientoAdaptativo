# Estado actual
Consulta docs/ACCESO.md y docs/QA.md para el despliegue actual. Las fases F0–F7 de abajo son el registro histórico y no sustituyen estas guías.

# STATE — bitácora viva (la IA la actualiza al cerrar cada tarea, máx. 5 líneas por entrada)

## Fases
- [x] F0 Setup, configs, contracts.ts, constants, schema.sql
- [x] F1 Motores (engines) + tests
- [x] F2 UI base + /preview (mocks)
- [x] F3 Visuales + features + /hoy y /progreso (mocks)
- [x] F4 Supabase + auth + middleware + /login
- [x] F5 Importador Excel + Banco de planes + /planes
- [x] F6 APIs session/progress/proxy + UI conectada + offline
- [x] F7 PWA + auditoría + build + deploy

## Decisiones tomadas (agregar aquí)
- F0: Next.js 16.5 + React 19 + TS 6 strict + Tailwind v4 + Vitest 5 instalados en Codigo/. `typecheck` y `lint` en verde.
- F1: 7 módulos POO en `src/engines/` + `math.ts` + 6 suites de pruebas Vitest en verde.
- F2: Sistema OLED (`theme.ts`), hooks (`useDevice`, `useHaptics`, `useTimer`), 8 primitives, `SmartDisclosure` de 3 capas (lazy en DOM) y `/preview` con `mockData.ts`.
- F3: `BodyMapSVG` (18 músculos), `StreakCalendar` (84 días), `StrengthChart` (real + proyección), `DynamicTimerPill` global, 5 `ui/features/` y pantallas `/hoy` y `/progreso` (mocks).
- F4: Cliente Supabase solo servidor (`supabase.ts`), `userRepo` con caché 5 min de ejercicios, JWT HS256 `HttpOnly` + upgrade `plain:`->`bcrypt` (`auth.ts`, `/api/auth`), `middleware.ts` y `/login`.
- F5: `calendar.ts`, `excelPlanParser.ts`, `planService.ts`, `/api/plans`, `seed.sql` (29 ejercicios), `vacacional_8s.xlsx` (doble lunes), `alta_densidad_16s.xlsx` (4 mesociclos) y `/planes` con `PlanCard`, `ExcelImporter` y `CalibrateSheet`.
- F6: `sessionService`, `progressService`, `externalService`, `/api/{session,progress,proxy/[service]}`, `apiClient`, `offlineQueue`, `useApi` y `/hoy` + `/progreso` conectados con optimismo UI y cola offline.
- F7: PWA instalable (`manifest.json`, `icons/icon.svg`, `icon-maskable.svg`, metadata Apple Web App), cabeceras de seguridad en `next.config.ts`, auditoría cliente/servidor sin fugas, guía `docs/DEPLOY.txt` y build de producción limpio.
