MODULO: src/lib/ — utilidades de infraestructura.
supabase.ts (F4, SOLO servidor; primera linea `import 'server-only'`): createClient(URL, SERVICE_ROLE_KEY,
  {auth:{persistSession:false}}) singleton perezoso. Lanza error claro si faltan env vars.
auth.ts (F4, servidor): hashPassword (bcrypt 10), verifyPassword(plain, hash): si hash empieza "plain:" compara
  texto y devuelve {ok, upgrade:true}; signSession({sub,name,sex}) JWT HS256 (jose) exp JWT_DAYS;
  readSession(req|cookies) → payload|null; setSessionCookie(res) httpOnly, secure (en prod), sameSite lax,
  path /, maxAge; clearSessionCookie.
http.ts (F4, servidor): ok(data) / fail(code,message,status) → NextResponse ApiResult; requireUser(req) →
  userId o lanza 401; withErrors(handler) captura y devuelve fail('server_error') sin filtrar detalles.
calendar.ts (F6, puro): todayBogota(); weekOf(start,today)=floor(dias/7)+1; dayKeysFor(plan, date, day_moves)
  usa plan_obj.schedule[isoWeekday]; aplica movimientos de festivo; label simple ("Lunes · Mañana").
excelPlanParser.ts (F5, servidor): sigue docs/PLANTILLA_EXCEL.txt al pie de la letra. zod por hoja.
  parse(buffer) → {ok, plan:Plan, exercises:Exercise[], errors:{sheet,row,col,msg}[], warnings:string[]}.
  Expande "1-3" en semanas. warnings con VolumeMatrixEngine.planWeekVolume. templateSpec() → JSON con
  hojas/columnas/ejemplos (para la UI). templateWorkbook() → Buffer .xlsx de ejemplo (2 ejercicios, 1 semana).
apiClient.ts (F6, cliente): api<T>(path, init) → ApiResult<T>; fetch con credentials 'same-origin',
  AbortController (timeout 8 s), JSON. Nunca lanza: devuelve {ok:false}.
offlineQueue.ts (F6, cliente): enqueue({method,path,body}) en localStorage[QUEUE_KEY]; flush() en orden,
  quita al recibir ok; escucha 'online' y 'visibilitychange'; idempotencia por SetLog.id.
mockData.ts (F2): SessionDTO y ProgressDTO realistas (lun_am: press_inclinado_30, lateral_polea,
  reverse_pec_deck, ext_triceps_overhead, pushdown_unilateral) generados CON los engines, para /preview y F3.
