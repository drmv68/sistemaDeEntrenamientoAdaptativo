MODULO: src/config/ — Fase F0. TODAS las constantes y datos fijos (cero numeros magicos fuera de aqui).

constants.ts (export const, `as const`):
  INDIRECT_WEIGHT=0.5
  VOLUME_TARGETS = {1:{min:12,max:16,alert:18}, 2:{min:8,max:12,alert:14}, 3:{min:4,max:8,alert:10}}
    (musculo sin prioridad en el plan = nivel 2)
  E1RM_REP_CAP=30, EPLEY_LINEAR=12, EPLEY_DAMPING=8, EPLEY_DIVISOR=30
  INFERENCE_MAX_REPS=25, BOOST_COOLDOWN_DAYS=14
  EWMA_ALPHA=0.7; SLOPE_WINDOW=6; SAMPLES_MAX=12
  DROP_TOLERANCE=0.97 (caida = e1rm sesion < ewma previo * 0.97)
  DROPS_FOR_DELOAD=2 (mismo ejercicio seguidas); WEEK_DROPS_FOR_DELOAD=3 (ejercicios distintos misma semana)
  DELOAD_SET_FACTOR=0.6; DELOAD_RIR_PLUS=1
  PAIN_STOP=3, PAIN_SHIFT_REPS=2, PAIN_LOAD_CUT=0.10
  TECH_MIN_PROGRESS=4; TECH_CONSOLIDATE=2
  CHECKIN_DEFAULTS={sleep_h:7, energy:3, pain:0}; SET_DEFAULTS={pain:null, tech:null}
  READINESS_W={sleep:0.45, energy:0.35, pain:0.20}; READINESS_MIX={recovery:0.6, performance:0.4}
  READINESS_CUT={fire:0.75, solid:0.50}
  SEX_FACTOR={M:1, F:0.65}; LEVEL_FACTOR={novato:0.75, intermedio:1, avanzado:1.2}
  STEP_OPTIONS=[1.25,2.5,5]
  REST_DEFAULT={isolation:75, compound:150}; REST_MIN=60
  EDIT_WINDOW_H=24
  NUTRITION.rates en % del peso por semana según objetivo.
  NUTRITION={rates, kcal_per_kg_week:1100, clamp:200, step:50, min_weeks:3}
  CACHE_TTL_S={holidays:2592000, weather:3600, media:604800}
  HOT_TEMP_C=30; DEFAULT_COORDS={lat:2.9273, lon:-75.2819} (Neiva); TIMEZONE='America/Bogota'
  COOKIE_NAME='gym_session'; JWT_DAYS=30
  QUEUE_KEY='gym.queue'; CACHE_PREFIX='gym.cache.'

muscles.ts: MUSCLE_IDS (orden fijo) + MUSCLE_LABEL (español simple) + MUSCLE_VIEW ('front'|'back'):
  pecho_sup "Pecho alto"(front), pecho_medio "Pecho"(front), dorsal "Dorsales"(back),
  espalda_media "Espalda media"(back), trapecio "Trapecio"(back), delt_ant "Hombro frontal"(front),
  delt_lat "Hombro lateral"(front), delt_post "Hombro trasero"(back), biceps "Biceps"(front),
  triceps "Triceps"(back), antebrazo "Antebrazo"(front), core "Abdomen"(front), gluteo "Gluteos"(back),
  cuadriceps "Cuadriceps"(front), isquios "Femorales"(back), aductores "Aductores"(front),
  abductores "Abductores"(back), gemelos "Pantorrillas"(back)

exerciseCatalog.ts: EXERCISE_CATALOG: Exercise[] (catalogo base Smart Fit; base_ratio = fraccion del peso
  corporal para 8-10 reps, hombre intermedio; heuristica inicial, el motor la corrige tras la 1a sesion;
  mancuernas = peso por mano). Incluir al menos:
  id                    nombre                         ratio  step  primario(1) / secundarios(0.5)
  press_inclinado_30    Press inclinado 30° mancuernas 0.22   2.5   pecho_sup / delt_ant,triceps
  press_pecho_maquina   Press de pecho en maquina      0.60   5     pecho_medio / delt_ant,triceps
  aperturas_polea       Aperturas en polea             0.15   2.5   pecho_medio / delt_ant
  jalon_ancho           Jalon al pecho agarre ancho    0.60   5     dorsal / biceps,espalda_media
  remo_maquina          Remo sentado en maquina        0.60   5     espalda_media / dorsal,biceps,delt_post
  remo_mancuerna        Remo con mancuerna             0.30   2.5   dorsal / espalda_media,biceps
  pullover_polea        Pullover en polea              0.25   2.5   dorsal / triceps
  encogimientos         Encogimientos con mancuernas   0.35   2.5   trapecio / antebrazo
  ext_triceps_overhead  Extension triceps sobre cabeza 0.20   2.5   triceps / -
  pushdown_unilateral   Extension triceps en polea     0.15   1.25  triceps / -
  curl_inclinado        Curl inclinado mancuernas      0.10   1.25  biceps / antebrazo
  curl_predicador       Curl predicador maquina        0.25   2.5   biceps / antebrazo
  curl_martillo         Curl martillo                  0.14   1.25  antebrazo / biceps
  curl_muneca           Curl de muñeca                 0.12   1.25  antebrazo / -
  lateral_polea         Elevacion lateral en polea     0.06   1.25  delt_lat / -
  lateral_mancuerna     Elevacion lateral mancuernas   0.10   1.25  delt_lat / -
  reverse_pec_deck      Pajaro en maquina (posterior)  0.35   2.5   delt_post / espalda_media
  press_militar_maq     Press de hombro en maquina     0.45   5     delt_ant / triceps,delt_lat
  hack_squat            Sentadilla hack                1.00   5     cuadriceps / gluteo
  prensa                Prensa de piernas              2.00   10    cuadriceps / gluteo
  ext_cuadriceps        Extension de cuadriceps        0.60   5     cuadriceps / -
  peso_muerto_rumano    Peso muerto rumano             0.80   5     isquios / gluteo
  curl_femoral_sentado  Curl femoral sentado           0.50   5     isquios / -
  hip_thrust            Hip thrust en maquina          1.00   5     gluteo / isquios
  aductor_maquina       Aductores en maquina           0.60   5     aductores / -
  abductor_maquina      Abductores en maquina          0.60   5     abductores / -
  gemelo_prensa         Gemelos en prensa (rodilla recta) 1.20 10   gemelos / -
  gemelo_pie            Gemelos de pie en maquina      1.00   5     gemelos / -
  crunch_polea          Crunch en polea                0.40   5     core / -
  Sustitutos: entre ejercicios del mismo musculo primario (2-3 por ejercicio).
  simple_tip y tech_science: 1 frase cada uno, lenguaje simple / tecnico (ej. overhead: "Codos fijos
  apuntando arriba, baja hasta sentir el estiramiento" / "Cabeza larga en estiramiento: ~40% mas
  hipertrofia que pushdown (Maeo 2023)").

copy.ts: TODOS los textos de UI en español simple (titulos, botones, estados, mensajes de error,
  reason_simple de cada Prediction.action, frases de StatusPill). Un solo lugar para cambiar el tono.
