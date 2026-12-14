MODULO: src/app/ (paginas) + src/middleware.ts
middleware.ts (F4): matcher ['/hoy','/progreso','/planes','/api/:path*']. Excluye /api/auth. Verifica JWT
  (jose) de COOKIE_NAME. Sin JWT: paginas → redirect /login; /api → 401 JSON ApiResult. Pasa x-user-id en headers.
layout.tsx (F2/F7): html lang es, fondo OLED, fuente system-ui (sin Google Fonts = 0 KB), metadata + viewport
  (themeColor #09090B, width device-width, maximumScale 1), link manifest.
globals.css (F2): @import "tailwindcss"; variables CSS de ui/tokens; body sin scroll horizontal;
  @media (prefers-reduced-motion) desactiva animaciones; clases utilitarias .tap (min 44px).
page.tsx: redirect('/hoy'). not-found.tsx: mensaje simple + boton a /hoy.
login/page.tsx (F4, client): logo SVG, campos "Tu ID" (inputMode numeric) y "Contraseña", boton con spinner,
  error en 1 linea (copy.ts). POST /api/auth → router.replace('/hoy').
preview/page.tsx (F2): laboratorio visual con mockData: todos los primitives, 3 capas, timer, BodyMap.
  En produccion → notFound().
(main)/layout.tsx (F2): contenedor max-w-md centrado + BottomNav fija + DynamicTimerPill global (contexto).
(main)/hoy/page.tsx (F3 mock → F6 real): useApi('/api/session'). SessionHeader + DailyCheckIn (colapsado) +
  lista ExerciseCard + boton "Terminar sesion" (PATCH close → muestra StatusPill resultado con animacion).
  Sin plan → tarjeta "Elige tu plan" a /planes. Dia de descanso → tarjeta "Hoy toca descansar" + mini progreso.
  Sesion doble → tabs AM/PM (sibling_days).
(main)/progreso/page.tsx (F3 → F6): useApi('/api/progress'). Orden: resumen (4 numeros), BodyMapSVG,
  StreakCalendar, StrengthChart (selector de ejercicio en chips), NutritionCard.
(main)/planes/page.tsx (F5): lista PlanCard, SwapSheet/edicion ligera, CalibrateSheet, ExcelImporter (colapsado).
