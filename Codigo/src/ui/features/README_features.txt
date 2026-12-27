MODULO: ui/features/ — F3/F5. Componen primitives + disclosure. Reciben DTOs, emiten eventos.
SessionHeader.tsx: {session} "Semana 3 de 8 · Lunes mañana", ProgressRing de series hechas/total, StatusPill,
  chip "Semana suave" si is_deload, chips extras (festivo, calor "Hidratate extra").
DailyCheckIn.tsx: colapsado por defecto ("¿Como llegas hoy?"); al abrir: sueño (stepper horas), energia
  (5 emojis), dolor (0-3). Valores por defecto = CHECKIN_DEFAULTS (no obliga a llenar). onSave(checkin).
ExerciseCard.tsx: capa 0 = nombre (trigger SmartDisclosure capa1 tip/capa2 tech), chip musculo, fila de
  series (puntos: hecha/pendiente), NumberStepper kg (step_kg) y reps, boton ✓ grande.
  ✓ → onSet(SetLog con id=crypto.randomUUID(), rir=prediction.rir, pain=0, tech=4) + vibrar + timer(rest_s).
  Link discreto "Algo no fue bien" → mini selector dolor 0-3 / tecnica / "maquina ocupada" (abre SwapSheet).
  Al completar todas las series: se comprime (scale+opacity) mostrando resumen "3×10 · 22,5 kg ✓".
  Muestra prediction.reason_simple pequeño ("Subimos 2,5 kg: lo dominaste la vez pasada").
SwapSheet.tsx: BottomSheet con substitutes (solo esos). onSwap(to) → PATCH plans edit swap.
PlanCard.tsx: titulo, descripcion, semanas, badge "Activo · semana N"; boton "Activar" con confirmacion
  ("Tu fuerza aprendida se conserva").
ExcelImporter.tsx: colapsado. Muestra templateSpec como lista de 3 hojas con semaforo, boton "Descargar
  plantilla", input file .xlsx, resultado: errores por fila (rojo) / avisos (ambar) / exito (verde).
CalibrateSheet.tsx: elegir ejercicio + kg + repeticiones → POST /api/calibration. Texto: "Haz una serie
  pesada de 6-10 repeticiones y anotala aqui".
NutritionCard.tsx: peso promedio semanal (mini sparkline), ritmo kg/sem, mensaje simple y kcal_adjust;
  boton "Anotar peso de hoy" (stepper, por defecto ultimo peso).
