MODULO: src/types/contracts.ts — Fase F0. CONTRATO UNICO. Todos los modulos importan de aqui.
Escribir exactamente estos tipos (export). Sin any. Fechas = string ISO 'YYYY-MM-DD' (o ISO completo en *_at).

MuscleId = union de ids de config/muscles.ts (usar `typeof MUSCLE_IDS[number]`).
Sex='M'|'F'  Level='novato'|'intermedio'|'avanzado'  Readiness='fire'|'solid'|'tired'
Technique='normal'|'myo_reps'|'rest_pause'|'cluster'|'drop_set'|'stretched_partials'
Priority=1|2|3

ExerciseMemory { e1rm:number; ewma:number; slope:number /*kg e1RM por semana*/; sd:number;
  last_kg:number; last_reps:number[]; last_rir:number; last_pain:number; last_tech:number;
  drops_in_row:number; samples:{date:string; e1rm:number}[] /*max 12, FIFO*/ ; updated:string }
UserState { active_plan_id:string|null; plan_start_date:string|null; e1rm_map:Record<string,ExerciseMemory>;
  custom_swaps:Record<string,string> /*ex_id original -> sustituto*/; step_overrides:Record<string,number>;
  day_moves:Record<string,string> /*fecha original -> fecha nueva*/; deload_flag:boolean;
  deload_until:string|null; plan_history:{plan_id:string; start:string; end:string|null}[];
  body_weights:{date:string; kg:number}[] /*max 90*/ }
UserPublic { id; name; sex:Sex; weight_kg; height_cm:number|null; level:Level; state_obj:UserState }
UserRow = UserPublic & { pass_hash:string }   // SOLO servidor

ExerciseMeta { muscles:Partial<Record<MuscleId,1|0.5>>; substitutes:string[]; simple_tip:string;
  tech_science:string; media_query?:string }
Exercise { id; name; step_kg:number; is_compound:boolean; base_ratio:number; meta_obj:ExerciseMeta }

PlanItem { order:number; ex_id:string; sets:number; rep_min:number; rep_max:number; rir:number;
  rest_s:number; tempo:string|null; technique:Technique }
PlanObj { description:string; deload_weeks:number[]; priority:Partial<Record<MuscleId,Priority>>;
  schedule:Record<string,string[]> /*'1'..'7' -> day_keys*/; weeks:Record<string,Record<string,PlanItem[]>> }
Plan { id; title; weeks_total:number; plan_obj:PlanObj }

SetLog { id:string /*uuid cliente, idempotencia*/; ex_id:string; set_idx:number; kg:number; reps:number;
  rir:number; pain:0|1|2|3; tech:1|2|3|4|5; done_at:string }
CheckIn { sleep_h:number; energy:1|2|3|4|5; pain:0|1|2|3 }
LogObj { sets:SetLog[]; checkin:CheckIn; body_kg?:number; swaps:Record<string,string> }
SessionLog { id; user_id; plan_id; session_date; week_num; day_key; status:Readiness|null; log_obj:LogObj; closed_at:string|null }

Prediction { kg:number; reps:number; sets:number; rir:number;
  action:'new'|'up'|'reps_up'|'hold'|'consolidate'|'cut_pain'|'deload'; reason_simple:string; swap_to?:string }
SessionItemDTO { ex_id; original_ex_id; name; chip:MuscleId; plan:PlanItem; prediction:Prediction;
  step_kg:number; layer1:{tip:string; media_query?:string}; layer2:{tech:string; science:string; e1rm:number|null};
  substitutes:{id:string; name:string}[]; done:SetLog[] }
SessionDTO { date; week:number; weeks_total:number; day_key; day_label:string; sibling_days:string[] /*AM/PM*/;
  is_deload:boolean; status:Readiness|null; editable:boolean; items:SessionItemDTO[];
  extras:{holiday?:string; hot?:boolean} ; plan_finished:boolean }
MuscleVolume { muscle:MuscleId; direct:number; indirect:number; fractional:number; target_min:number;
  target_max:number; heat:number /*0..1*/; alert:'low'|'ok'|'high' }
StrengthSeries { ex_id; name; points:{date:string; e1rm:number}[]; projection:{date:string; e1rm:number}[]; slope_week:number }
NutritionInsight { weekly_avg:{week:number; kg:number}[]; rate_kg_week:number|null; kcal_adjust:number; message:string }
ProgressDTO { week:number; volume:MuscleVolume[]; streak:{date:string; status:Readiness|'rest'}[];
  strength:StrengthSeries[]; nutrition:NutritionInsight; summary:{done_sessions:number; total_sessions:number; fire_days:number; tired_days:number} }
PlanCardDTO { id; title; description; weeks_total:number; active:boolean; current_week:number|null }
ApiResult<T> = {ok:true; data:T} | {ok:false; error:{code:string; message:string}}
