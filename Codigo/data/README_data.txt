MODULO: data/ — Fase F5
plans/: aqui van los Excel YA convertidos a la plantilla (docs/PLANTILLA_EXCEL.txt), ej:
  vacacional_8s.xlsx  (plan vacacional 8 semanas, version corregida: volumen fraccional, orden sin
                       pre-fatiga, sin gemelo sentado, press inclinado 30 recuperado, descansos >= 60 s)
  alta_densidad_16s.xlsx (plan v4 16 semanas con myo_reps/cluster/rest_pause)
planService.seedDefaults() lee estos archivos (si existen) y los importa. Si no existen, no falla.
Los Excel originales del dueño estan fuera del repo; el dueño los adapta a la plantilla.
