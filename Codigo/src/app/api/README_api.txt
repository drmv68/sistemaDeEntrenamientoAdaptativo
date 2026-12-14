MODULO: src/app/api/ — rutas DELGADAS (auth → zod → service → ApiResult). runtime nodejs (bcrypt/xlsx).
Todas devuelven ApiResult<T> via lib/http.ts. userId = x-user-id (middleware) o readSession.
auth/route.ts (F4):
  POST {id,password} → userRepo.getUser → verifyPassword (si upgrade → upgradeHash) → set cookie → {name}.
       Error generico 'bad_credentials' (no revelar si existe el id) + espera 400 ms.
  DELETE → borra cookie.
session/route.ts (F6):
  GET ?day=lun_pm(opcional) → SessionDTO.
  PATCH body discriminado por action (zod): 'set' {date,day_key,set} | 'checkin' {date,day_key,checkin,body_kg?}
        | 'close' {date,day_key}. Respuestas: set → {ok}, checkin → {ok}, close → {status,next}.
progress/route.ts (F6): GET → ProgressDTO. Header Cache-Control private, max-age=60.
plans/route.ts (F5):
  GET → PlanCardDTO[] | ?template=info → templateSpec | ?template=download → .xlsx (Content-Disposition).
  POST multipart file (.xlsx, max 2 MB) → {plan_id, warnings} | errores 422 con lista fila/columna.
  PATCH {action:'select', plan_id} | {action:'edit', edit} | {action:'calibrate', ex_id, kg, reps}.
proxy/[service]/route.ts (F6): service ∈ holidays|weather|media (otro → 404). Query validada con zod.
  Cache-Control public, s-maxage segun CACHE_TTL_S. Devuelve null en data si el externo falla (nunca 500).
