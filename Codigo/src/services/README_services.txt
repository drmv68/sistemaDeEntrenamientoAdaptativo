MODULO: src/services/ — orquestacion servidor (import 'server-only'). Unico lugar con acceso a BD.
userRepo.ts (F4): getUser(id) → UserRow|null; getPublic(id) → UserPublic; saveState(id, state) (update
  state_obj + updated_at); upgradeHash(id, hash). getLogs(userId, {from?, limit?}); upsertLog(log);
  getExercises(ids?) con cache en memoria del proceso (Map, 5 min).
planService.ts (F5):
  list(userId) → PlanCardDTO[]. importExcel(buffer) → parser → upsert exercises + insert plan (si plan_id
  existe → error 'plan_exists' salvo flag replace). selectPlan(userId, planId): cierra plan_history actual,
  active_plan_id=planId, plan_start_date=lunes de la semana actual (o hoy si es lunes), deload_flag=false,
  CONSERVA e1rm_map. lightEdit(userId, edit):
    {type:'swap', ex_id, to}: `to` debe estar en exercise.meta_obj.substitutes, si no → 400 'swap_not_allowed'.
    {type:'step', ex_id, step}: step ∈ STEP_OPTIONS.  {type:'move_day', from, to}: to dentro de la misma semana
    y sin otra sesion ese dia. Cualquier otro tipo → 400 'edit_locked'.
  calibrate(userId, ex_id, kg, reps) → BaselineEngine.fromTest → guarda en e1rm_map.
  seedDefaults(): importa data/plans/*.xlsx si existen + EXERCISE_CATALOG.
sessionService.ts (F6):
  getToday(userId, dayKey?) → SessionDTO: sin plan activo → items [] y plan_finished/flag para ir a /planes.
    semana = calendar.weekOf; si semana > weeks_total → plan_finished true. day_keys de hoy (si no hay:
    dia de descanso, items []). Aplica custom_swaps. is_deload = week ∈ deload_weeks || deload_flag.
    Por item: Baseline + Adaptive.predict + PlainLanguageAdapter. Une sets ya hechos del log de hoy.
    Editable si abierto. Último cierre corregible hasta 24 h con memoria anterior disponible.
  saveSet(userId, {date, day_key, set:SetLog}) → upsert por set.id dentro de log_obj.sets (crea log si no hay,
    checkin por defecto). Si log sellado → 409 'session_locked'.
  saveCheckIn(userId, {date, day_key, checkin, body_kg?}) → guarda; body_kg tambien en state.body_weights.
  close(userId, {date, day_key}) → para cada ex_id: Adaptive.updateMemory; Readiness.compute → status;
    cuenta caidas de la semana → needsDeload → deload_flag (deload_until = fin de la semana siguiente);
    limpia deload_flag si deload_until ya paso. Guarda log (closed_at) y state. Devuelve {status, next:SessionDTO}.
progressService.ts (F6): get(userId) → ProgressDTO: series por ex_id de los logs de la semana actual →
  VolumeMatrixEngine; streak ultimos 84 dias (dia sin log = 'rest'); strength top 6 ejercicios del plan
  (samples + Adaptive.project); Nutrition; summary.
externalService.ts (F6): holidays(year) Nager.Date https://date.nager.at/api/v3/PublicHolidays/{year}/CO;
  weather(lat,lon) Open-Meteo https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&current=temperature_2m;
  media(query) wger https://wger.de/api/v2/ (buscar ejercicio por nombre en ingles, devolver 1 imagen + 1 linea;
  verificar endpoint vigente en su doc). fetch con `next:{revalidate: CACHE_TTL_S.x}`, timeout 4 s, si falla → null.
