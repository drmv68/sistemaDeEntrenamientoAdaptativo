PROYECTO: GYM ADAPTATIVO (PWA movil) — README GENERAL
=========================================================
LEER SIEMPRE ANTES DE TOCAR CODIGO (y SOLO esto + lo del modulo):
  1) README_GENERAL.txt   2) docs/STATE.md   3) src/types/README_types.txt (+ contracts.ts)
  4) src/config/README_config.txt   5) README_<modulo>.txt del modulo que vas a programar.
Documentacion del dueño (contexto humano, solo si algo no esta aqui): ../Documentación/

0. PROTOCOLO IA (ahorro de tokens, obligatorio)
- 1 tarea = 1 modulo (carpeta). No leas otras carpetas salvo los index/contratos.
- No expliques ni resumas: escribe codigo. Respuesta final <= 5 lineas.
- Los archivos ya existen vacios: RELLENALOS. No renombres archivos, carpetas ni propiedades.
- Si un contrato necesita cambiar: edita contracts.ts + README_types.txt + anota en STATE.md.
- Numeros magicos PROHIBIDOS: todo umbral/factor vive en src/config/constants.ts.
- Solo librerias de la lista (seccion 2). Nada de any. TypeScript strict.
- Al cerrar tarea: `npm run typecheck` y `npm run lint` limpios (+ `npm test` si tocaste engines).
  Marca la fase en docs/STATE.md y agrega decisiones nuevas en "Decisiones tomadas".
- Duda no resuelta aqui: elige la opcion MAS eficiente, sigue, y anotala en STATE.md.

1. QUE ES
App web instalable (PWA) para entrenar en el gym desde el celular(principalmente) o PC. Cada usuario (creado a mano por el
admin en Supabase) elige un plan del Banco de Planes, ve la sesion de HOY con pesos y reps ya
calculados, solo toca +/- y ✓. El sistema aprende de cada serie (motores matematicos) y reduce lo que
hay que escribir. Lenguaje simple; lo tecnico escondido tras (?).

2. STACK FIJO
Next.js 15 (App Router) + React 19 + TypeScript strict + Tailwind CSS v4 + Supabase (Postgres/JSONB)
+ jose (JWT, Edge) + bcryptjs + zod + xlsx (SheetJS) + vitest. Deploy: Vercel (vercel.app). Repo: GitHub.
PROHIBIDO: librerias UI (MUI, Chakra, etc.), de graficas (recharts, chart.js), redux/zustand, axios,
moment/dayjs, framer-motion. Graficas y cuerpo = SVG propio. Animaciones = CSS transform/opacity.

SETUP (fase 0, dentro de /Codigo; el git esta en la carpeta padre):
  npm init -y
  npm i next react react-dom @supabase/supabase-js jose bcryptjs zod
  npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
  npm i -D typescript @types/react @types/react-dom @types/node @types/bcryptjs tailwindcss @tailwindcss/postcss postcss vitest eslint eslint-config-next
  package.json scripts: dev, build, start, lint (next lint / eslint .), typecheck (tsc --noEmit), test (vitest run)
  tsconfig: strict true, paths "@/*" -> "src/*".
  Vercel: Root Directory = "Codigo". Variables de entorno: ver .env.example.
  Probar en celular local: `npm run dev -- -H 0.0.0.0` y abrir http://IP-del-PC:3000

3. ARQUITECTURA (dependencias en UNA sola direccion)
  ui/  →  app/(pages)  →  lib/apiClient  →  app/api/(routes)  →  services/  →  engines/ + lib/supabase
  types/ y config/ los usan todos. Reglas:
  - engines/: matematica PURA (sin fetch, sin BD, sin React, sin Date.now() interno: la fecha entra por parametro).
  - app/api/: delgadas → autenticar, validar con zod, llamar service, responder ApiResult<T>.
  - services/: orquestan BD + engines. Unico lugar que habla con Supabase (via userRepo/supabase.ts).
  - ui/: componentes tontos (props tipadas, emiten eventos). Solo pages y ui/features usan useApi.
  - pass_hash y SERVICE_ROLE_KEY NUNCA salen del servidor ni se importan en 'use client'.

4. FLUJO PRINCIPAL
  /login → POST /api/auth → cookie JWT → /hoy
  /hoy → GET /api/session → sessionService (user + plan + logs → engines) → SessionDTO (<5 KB)
  usuario ✓ → UI optimista (0 ms) + offlineQueue → PATCH /api/session → guarda log, actualiza memoria
  → devuelve prediccion/estado nuevo. /progreso → GET /api/progress. /planes → /api/plans.
  "Tiempo real" v1 = UI optimista + refetch al volver a la app (focus) + revalidar tras mutacion.
  (Supabase Realtime queda para v2.)

5. UX "3 CAPAS" (en TODA la app)
  Capa 0: limpio (nombre, chip musculo, peso/reps pre-llenados, -/+, ✓).
  Capa 1: hover (PC, 120 ms) o tap en titulo (movil) → Popover/BottomSheet con 1 frase simple + visual.
  Capa 2: boton (?) dentro de Capa 1 → detalle tecnico (RIR, tempo, e1RM, ciencia).
  Capas cerradas = NO montadas en el DOM. Estilo OLED, 1 color por estado, un solo pulgar.

6. FASES (en orden; el dueño revisa al final de cada una)
  F0 Setup + configs + contracts.ts + constants + schema.sql        → revisar: compila vacio
  F1 engines/ + tests                                              → revisar: npm test verde
  F2 ui/tokens, primitives, disclosure + /preview con mockData      → revisar: localhost:3000/preview
  F3 ui/visuals + ui/features + /hoy y /progreso con mocks          → revisar: en el celular
  F4 supabase.ts + auth + middleware + /login                       → revisar: login real
  F5 excelPlanParser + planService + /api/plans + /planes + seed    → revisar: importar Excel
  F6 session/progress/external services + APIs + conectar UI + offline → revisar: entreno completo
  F7 PWA + auditoria memoria/seguridad + build + deploy Vercel      → revisar: app instalada

7. DECISIONES YA TOMADAS (no re-discutir)
  - BD: Supabase, 4 tablas (users, exercises, plans, logs), datos dinamicos en JSONB. RLS activado SIN
    politicas: solo el servidor (service role) lee/escribe.
  - Usuarios: los crea/borra el admin a mano en Supabase. Contraseña inicial "plain:xxxx" se convierte
    a bcrypt en el primer login. Sin registro publico en v1.
  - Planes: Banco comun. Importacion por Excel con plantilla fija (docs/PLANTILLA_EXCEL.txt).
    Cambiar de plan conserva la memoria de fuerza (e1rm_map).
  - Edicion ligera: solo sustitutos validos, mover dia, salto de peso. Lo demas bloqueado.
  - Sesiones: editable hasta 24 h despues de cerrada; luego sellada.
  - Volumen fraccional: directas x1 + indirectas x0.5. e1RM Epley con tope 12 (reps+RIR de la MISMA serie).
  - Cache cliente: hook propio useApi (memoria + localStorage). Sin TanStack.
  - Idioma UI: español simple. Zona horaria America/Bogota.

8. GLOSARIO SIMPLE (para textos de UI)
  Serie = una tanda de repeticiones. RIR = repeticiones que te guardas antes de no poder mas.
  e1RM = peso maximo estimado para 1 repeticion. Descarga = semana suave para recuperar.
  Volumen fraccional = series que cuentan para un musculo (directas 1, ayudas 0.5).
