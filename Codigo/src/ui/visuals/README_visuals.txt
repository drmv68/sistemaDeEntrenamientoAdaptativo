MODULO: ui/visuals/ — F3. SVG propio, cada componente < 4 KB.
BodyMapSVG.tsx: {volume:MuscleVolume[], view:'front'|'back' (toggle)} silueta simplificada (formas redondeadas,
  no anatomia detallada) con un <path> por MuscleId (data-muscle). Opacidad = heat; alert high = color fire.
  Cada musculo envuelto en SmartDisclosure: simple "Hombro lateral: 9 de 12-16 series esta semana" /
  tech "Directas 8 + 0.5×2 indirectas = 9 fraccionales · Meta P1 12-16".
StreakCalendar.tsx: {streak} cuadricula 7 filas × 12 columnas (84 dias), celdas 10px redondeadas, color por
  estado; tap en celda → disclosure con fecha y estado. Leyenda mini.
StrengthChart.tsx: {series:StrengthSeries} viewBox fijo 320×140; linea solida (points) + punteada (projection);
  ejes minimos (solo 3 marcas). Puntos tocables → disclosure "Subiste 4 kg en 3 semanas" / tech "e1RM, pendiente kg/sem".
DynamicTimerPill.tsx: pastilla fija abajo (encima de BottomNav), muestra mm:ss y anillo; botones +15 y Saltar;
  aparece con slide-up al iniciar descanso (contexto global en (main)/layout), vibra al terminar.
