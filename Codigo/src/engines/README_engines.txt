MODULO: src/engines/ — Fase F1. Matematica pura POO. Sin BD, sin fetch, sin React. Fecha por parametro.
Constantes desde config/constants.ts. Tipos desde types/contracts.ts. Redondeo SIEMPRE con math.roundTo.

math.ts (funciones puras): roundTo(x, step) = Math.round(x/step)*step; clamp(x,a,b); mean; sd (muestral,
  0 si n<2); linearSlope(points:{x,y}[]) minimos cuadrados (0 si n<2); epley(kg,reps,rir) =
  kg * factor. Para r = clamp(reps + rir, 0, 30), usar a = r si r <= 12. Si r > 12, a = 12 + 8 * ln(1 + (r - 12) / 8).
  factor = 1 + a / 30. loadFor(e1rm,reps,rir) = e1rm / factor.
  weeksBetween(dateA,dateB).

BaseEngine.ts: abstract class BaseEngine<TCfg,TIn,TOut> { protected readonly cfg: Readonly<TCfg>;
  private cache = new Map<string,TOut>(); constructor(cfg); abstract compute(input:TIn):TOut;
  protected memo(key, fn) usa cache; dispose(): limpia cache. }

BaselineEngine.ts (cfg: {sex, weight_kg, level, history?, catalog?}): compute({exercise, memory?, target:{reps,rir}})→{kg, source:'memory'|'estimate'|'transfer'}
  - Con memory: kg = roundTo(loadFor(memory.ewma, reps, rir), step_kg).
  - Sin memory: kg = roundTo(weight_kg*base_ratio*SEX_FACTOR[sex]*LEVEL_FACTOR[level]*k, step_kg), minimo step_kg.
  k usa la media de razones entre fuerza aprendida y estimada en ejercicios afines, limitada a [0.65, 1.55]. Sin datos k = 1. Referencia del catálogo de 9 repeticiones con RIR 2.
  - fromTest(kg,reps,rir?) → ExerciseMemory inicial (e1rm=ewma=epley, slope 0, sd 0) para calibrar.

AdaptiveEngine.ts (cfg: {today}): 
  updateMemory(prev:ExerciseMemory|undefined, sets:SetLog[], date) → ExerciseMemory
    session_e1rm = max(epley(set.kg,set.reps,set.rir)) de sets con reps>0.
    ewma = prev? EWMA_ALPHA*session_e1rm + (1-EWMA_ALPHA)*prev.ewma : session_e1rm.
    samples push FIFO (SAMPLES_MAX). slope = linearSlope(ultimos SLOPE_WINDOW, x=semanas desde el 1o).
    sd = sd de ultimos e1rm. drops_in_row = session_e1rm < prev.ewma*DROP_TOLERANCE ? prev+1 : 0.
    last_* desde la sesion (last_rir/pain/tech = ultima serie; last_pain = max de pain).
  predict(item:PlanItem, mem|undefined, baselineKg, ctx:{is_deload, step_kg, substitutes}) → Prediction
    Orden de reglas (la primera que aplica gana):
    1 sin mem → action 'new', kg=baselineKg, reps=rep_min.
    2 mem.last_pain>=PAIN_STOP → 'cut_pain', kg=roundTo(last_kg*(1-PAIN_LOAD_CUT)), swap_to=substitutes[0].
    3 is_deload → 'deload', kg=last_kg, sets=max(1,round(sets*DELOAD_SET_FACTOR)), rir=item.rir+DELOAD_RIR_PLUS.
    4 todas last_reps>=rep_max && last_rir>=item.rir && last_tech>=TECH_MIN_PROGRESS → 'up', kg=last_kg+step, reps=rep_min.
    5 min(last_reps)<rep_min || last_rir<item.rir-1 || last_tech<=TECH_CONSOLIDATE → 'consolidate', kg=last_kg, reps=rep_min.
    6 resto → 'reps_up', kg=last_kg, reps=min(max(last_reps)+1, rep_max).
    Tecnicas especiales (myo_reps/rest_pause/cluster/drop_set/partials): progresar SOLO con la 1a serie (activacion).
    reason_simple = copy.ts segun action.
  project(mem, weeksAhead=4) → {date,e1rm}[] lineal con slope desde ewma (no negativa si slope<0: plana).
  needsDeload(memories del plan, weekDrops:number) → boolean (algun drops_in_row>=DROPS_FOR_DELOAD o weekDrops>=WEEK_DROPS_FOR_DELOAD).

VolumeMatrixEngine.ts (cfg: {exercises:Exercise[], priority}): construye matriz dispersa
  Map<ex_id, [MuscleId,weight][]> una vez (memo). compute(setsByEx:Record<ex_id,number>) → MuscleVolume[]
  direct += sets si weight 1; indirect += sets si 0.5; fractional = direct + INDIRECT_WEIGHT*indirect.
  target = VOLUME_TARGETS[priority[m] ?? 2]; heat = clamp(fractional/target.max,0,1);
  alert = fractional<target.min?'low': fractional>target.alert?'high':'ok'.
  planWeekVolume(plan, week) → mismo calculo con series PLANIFICADAS (para avisos del importador).

ReadinessEngine.ts: compute({checkin, perf:{session_e1rm, ewma_prev, sd}[]}) → {score, status}
  recovery = 0.45*min(sleep/8,1) + 0.35*energy/5 + 0.20*(1-pain/3) (pesos de READINESS_W).
  z por ejercicio = (e1rm - ewma_prev)/max(sd, ewma_prev*0.01); perfScore = clamp(0.5 + mean(z)/4, 0, 1)
  (sin datos de perf → perfScore=0.5). score = 0.6*recovery + 0.4*perfScore.
  status = score>=0.75 'fire' | >=0.50 'solid' | 'tired'.

NutritionEngine.ts: compute({body_weights, goal, weight_kg, start_date?}) → NutritionInsight
  promedio semanal; si semanas con datos < min_weeks → kcal_adjust 0, mensaje "Sigue pesandote".
  rate = linearSlope(promedios). Comparar 100 * rate / weight_kg con NUTRITION.rates[goal].
  kcal_adjust = roundTo(clamp((objetivo_medio - rate)*kcal_per_kg_week, -clamp, clamp), step) solo fuera de rango.

PlainLanguageAdapter.ts (estatico, sin estado): 
  rir(n): 0 "Hasta que no salga otra limpia" | n "Para cuando sientas que te quedan n".
  tempo("3-1-1-0"): "Baja en 3 s, pausa 1 s abajo, sube en 1 s".
  technique: myo_reps "Una serie larga, 5 respiraciones y mini-series de 3-5" | rest_pause "Al terminar,
  15 s de pausa y saca unas mas" | cluster "Divide la serie en bloques cortos con 15-20 s de pausa" |
  drop_set "Al terminar baja ~25% el peso y sigue sin descanso" | stretched_partials "Al final, medias
  repeticiones en la parte mas estirada" | normal "".
  layer1(item, exercise) → 1 frase (tip + tecnica). layer2(item, mem) → "RIR x · Tempo y · e1RM z kg · ciencia".

index.ts: re-exporta todo.
__tests__/engines.test.ts (vitest): epley con amortiguación después de 12; roundTo; cada regla de predict (1-6); ewma y drops;
  matriz fraccional (press = pecho 1, triceps 0.5); readiness cortes; nutricion clamp ±200.
