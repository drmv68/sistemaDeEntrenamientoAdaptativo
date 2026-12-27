// CONTRATO ÚNICO del proyecto. Todos los módulos importan tipos desde aquí.
import type { MuscleId } from '@/config/muscles';
export type { MuscleId } from '@/config/muscles';

export type Sex = 'M' | 'F';
export type Level = 'novato' | 'intermedio' | 'avanzado';
export type PlanGoal = 'muscle' | 'cut' | 'strength' | 'balance';
export type Readiness = 'fire' | 'solid' | 'tired';
export type Technique = 'normal' | 'myo_reps' | 'rest_pause' | 'cluster' | 'drop_set' | 'stretched_partials';
export type Priority = 1 | 2 | 3;
export type Pain = 0 | 1 | 2 | 3;
export type Tech = 1 | 2 | 3 | 4 | 5;
export type Energy = 1 | 2 | 3 | 4 | 5;

export type TurnMoveMode = 'move' | 'swap' | 'double' | 'merge';

export interface TurnMove {
  id: string;
  week_monday: string;
  from_date: string;
  from_key: string;
  to_date: string;
  to_key?: string;
  mode: TurnMoveMode;
  slot?: 'am' | 'pm';
}

export interface PlanOverrideEntry {
  painRange?: boolean;
  sets?: number;
  rep_min?: number;
  rep_max?: number;
  rir?: number;
  rest_s?: number;
  goal?: PlanGoal;
  reason?: string;
  source?: 'auto' | 'user';
  updated_at: string;
}

export interface UserPlanOverrides {
  user_id: string;
  plan_id: string;
  goal: PlanGoal;
  overrides_obj: Record<string, PlanOverrideEntry>;
  updated_at?: string;
}

// ---------- Usuario ----------
export interface ExerciseMemory {
  context?: string;
  recoveryDays?: number;
  surplus?: number;
  exceeded?: boolean;
  exceededTwice?: boolean;
  calibration?: boolean;
  provisional?: boolean;
  shadow?: import('@/engines/strengthShadow').Belief;
  e1rm: number;
  ewma: number;
  slope: number; // kg de e1RM por semana
  sd: number;
  last_kg: number;
  last_complete?: boolean;
  effort_reported?: boolean;
  last_reps: number[];
  last_rir: number;
  inferred_rir?: number;
  learned_rir?: number;
  intervals?: number[];
  stagnant_sessions?: number;
  watchTop?: { reps: number; sets: number; technique: PlanItem['technique']; count: number; bridgeDays?: number };
  // Último salto propuesto que quedó corto. Se limita al ejercicio y al rango que lo originaron.
  stepMiss?: { from: number; to: number; before: number; shortBy: number; date: string };
  responses?: import('@/engines/repFeedback').Attempt[];
  limitedTop?: boolean;
  extraMiss?: { kg: number; target: number; date: string };
  ceiling?: { reps: number; sets: number; count: number };
  pending_jump?: { date: string; kg: number; estimate: number };
  pain_guard?: number; // Sesiones completas pendientes de precaución
  last_pain: number | null;
  last_tech: number | null;
  drops_in_row: number;
  samples: { date: string; e1rm: number; partial?: boolean; test?: boolean }[]; // máx 12, FIFO
  updated: string;
}

export type WatchPlatform = 'apple' | 'wearos' | 'garmin' | 'coros' | 'huawei' | 'ble_hr';

export interface WatchPrefs {
  platform: WatchPlatform;
  auto_sync: boolean;
  device_name?: string;
}

export interface UserState {
  family_profile_id?: string;
  home_equipment?: string;
  active_bodyweight?: boolean;
  tutorial_v1?: "done" | "skipped";
  warmup_rev?: number;
  warmup?: import('@/lib/warmup').WarmupPrefs;
  watch?: WatchPrefs;
  revision?: string;
  run_id?: string;
  receipts?: string[];
  homeCarry?: UserState["recentTraining"];
  recentTraining?: { date: string; key: string; closedAt?: string; good: boolean; easy: string[]; home?: Record<string,import('@/engines/home').HomeMark> }[];
  active_plan_id: string | null;
  active_goal?: PlanGoal;
  plan_start_date: string | null;
  plan_pauses?: { date: string; days: number }[];
  e1rm_map: Record<string, ExerciseMemory>;
  temporary?: { date: string; swaps: Record<string, string> };
  custom_swaps: Record<string, string>; // ex_id original -> sustituto
  step_overrides: Record<string, number>;
  day_moves: Record<string, string>; // fecha original -> fecha nueva (retrocompatible)
  turn_moves?: TurnMove[]; // movimientos por turno: mover, intercambiar, doble jornada, unir
  plan_overrides_fallback?: Record<
    string,
    { goal: PlanGoal; overrides_obj: Record<string, PlanOverrideEntry> }
  >;
  deload_flag: boolean;
  deload_until: string | null;
  plan_history: { plan_id: string; start: string; end: string | null; sessions?: number; weeksTrained?: number; strengthChangePct?: Record<string, number>; goal?: PlanGoal }[];
  body_weights: { date: string; kg: number }[]; // máx 90
}

export interface UserPublic {
  created_at?: string;
  id: string;
  name: string;
  sex: Sex;
  weight_kg: number;
  height_cm: number | null;
  level: Level;
  state_obj: UserState;
}

/** SOLO servidor. Nunca enviar al cliente. */
export type UserRow = UserPublic & { pass_hash: string };

// ---------- Ejercicios ----------
export interface HomeExercise {
  unit: 'reps' | 's' | 'min' | 'm';
  mode: 'fuerza' | 'movilidad' | 'yoga' | 'pilates';
  material?: string;
  family?: string;
  level?: number;
  harder?: string;
  easier?: string;
  perSide?: boolean;
  position?: string;
}

export interface ExerciseMeta {
  home?: HomeExercise;
  muscles: Partial<Record<MuscleId, 1 | 0.5>>;
  substitutes: string[];
  simple_tip: string;
  tech_science: string;
  media_query?: string;
}

export interface Exercise {
  id: string;
  name: string;
  step_kg: number;
  is_compound: boolean;
  base_ratio: number;
  meta_obj: ExerciseMeta;
}

// ---------- Planes ----------
export interface PlanItem {
  order: number;
  ex_id: string;
  sets: number;
  rep_min: number;
  rep_max: number;
  rir: number;
  rest_s: number;
  tempo: string | null;
  technique: Technique;
}

export interface PlanObj {
  bodyweight?: boolean;
  archived?: boolean;
  exercises?: Exercise[];
  description: string;
  deload_weeks: number[];
  priority: Partial<Record<MuscleId, Priority>>;
  optional_turns?: string[]; // Ausente en planes anteriores. [] indica que todos son obligatorios.
  schedule: Record<string, string[]>; // '1'..'7' -> day_keys
  weeks: Record<string, Record<string, PlanItem[]>>;
}

export interface Plan {
  id: string;
  title: string;
  weeks_total: number;
  plan_obj: PlanObj;
}

// ---------- Registros ----------
export interface SetLog {
  late_entry?: boolean;
  homeEffort?: 'easy' | 'hard' | null;
  homeUnit?: HomeExercise['unit'];
  ratings_explicit?: boolean;
  confirmed?: boolean;
  revision?: number;
  device_id?: string;
  event_id?: string;
  id: string; // uuid generado en cliente (idempotencia)
  ex_id: string;
  set_idx: number;
  kg: number;
  reps: number;
  rir: number;
  inferred_rir?: number;
  effort_reported?: boolean;
  pain: Pain | null;
  tech: Tech | null;
  confidence_level?: 'watch_confirmed' | 'import_confirmed' | 'manual' | 'estimated';
  recovery?: import('@/engines/cardio').Recovery;
  hr_avg?: number;
  hr_peak?: number;
  source?: 'web' | 'watch' | 'watch_import';
  done_at: string;
}

export interface CheckIn {
  sleep_h: number;
  energy: Energy;
  pain: Pain;
}

export interface LogObj {
  watch_started_at?: string;
  watch_started?: boolean;
  watch_marks?: string[];
  sync_rev?: number;
  deleted_ids?: string[];
  fit_activity?: string;
  deload?: boolean;
  // Prescripción aplicada al comenzar. No recalcular tras un ajuste para la próxima visita.
  targets?: Record<string, { plan: PlanItem; prediction: Prediction; effective_id?: string }>;
  segments?: { ex_id: string; plan: PlanItem; prediction: Prediction }[];
  declined?: string[];
  confirmed?: string[];
  retroactive?: boolean;
  progressionProtected?: boolean;
  merged?: boolean;
  source_day_keys?: string[];
  records?: string[];
  revision?: string;
  run_id?: string;
  reported?: boolean;
  pending_close?: boolean;
  history_only?: boolean;
  receipt?: string;
  prior?: {
    overrides?: Record<string, PlanOverrideEntry | null>;
    goal?: PlanGoal;
    memory: Record<string, ExerciseMemory>;
    flag: boolean;
    until: string | null;
  };
  sets: SetLog[];
  checkin: CheckIn;
  body_kg?: number;
  swaps: Record<string, string>;
}

export interface SessionLog {
  id: string;
  user_id: string;
  plan_id: string;
  session_date: string;
  week_num: number;
  day_key: string;
  status: Readiness | null;
  log_obj: LogObj;
  closed_at: string | null;
}

// ---------- Motores / DTOs ----------
export type PredictionAction = 'new' | 'up' | 'reps_up' | 'hold' | 'consolidate' | 'cut_pain' | 'deload';

export interface Prediction {
  undoReps?: number;
  bridge?: boolean;
  evidence?: ReturnType<typeof import('@/engines/progression').nextLoad>['evidence'];
  kg: number;
  reps: number;
  sets: number;
  rir: number;
  action: PredictionAction;
  reason_simple: string;
  swap_to?: string;
}

// Resumen de lectura para Hoy. Nunca forma parte de la receta ni del registro.
export interface CoachReference {
  date: string;
  low: number;
  high?: number;
  kg?: number;
  target?: number;
}

export interface SessionItemDTO {
  reference?: CoachReference;
  homeChoice?: { original: SessionItemDTO; next: SessionItemDTO };
  homeBase?: Prediction;
  home?: HomeExercise;
  split?: 'previous' | 'current';
  interval?: number | null;
  basis?: { lastReps?: number; local?: boolean; base: Prediction; lastKg: number; tech: number | null; limit: number; extraRep?: boolean };
  is_compound?: boolean;
  ex_id: string;
  original_ex_id: string;
  name: string;
  chip: MuscleId;
  plan: PlanItem;
  prediction: Prediction;
  step_kg: number;
  layer1: { tip: string; media_query?: string };
  layer2: { tech: string; science: string; e1rm: number | null };
  turnSwap?: boolean;
  substitutes: { id: string; name: string; inferred?: boolean }[];
  adapted?: {
    key: string;
    reason: string;
    base_sets: number;
    base_rep_min: number;
    base_rep_max: number;
  };
  inferred_rir?: number;
  done: SetLog[];
}

export interface SessionDTO {
  previousClose?: { date: string; key: string };
  familyMessage?: string;
  coach?: import('@/engines/weekReview').RestCoach;
  suggest_restart?: boolean;
  watch_started?: boolean;
  watch_marks?: string[];
  watch?: WatchPrefs;
  watch_state?: string;
  sync_rev?: number;
  deleted_ids?: string[];
  warmup?: import('@/lib/warmup').Warmup;
  optional_pm?: string;
  morning_checkin?: CheckIn;
  summary?: ReturnType<typeof import('@/engines/summary').weeklySummary> & { records?: string[] };
  run_id?: string;
  goal?: PlanGoal;
  merged?: boolean;
  retroactive?: boolean;
  closed?: boolean;
  closing_pending?: boolean;
  correctable?: boolean;
  checkin?: CheckIn;
  date: string;
  week: number;
  weeks_total: number;
  day_key: string;
  day_label: string;
  sibling_days: string[];
  is_deload: boolean;
  status: Readiness | null;
  editable: boolean;
  items: SessionItemDTO[];
  extras: { holiday?: string };
  plan_finished: boolean;
}

export interface MuscleVolume {
  sources?: { id:string; name: string; sets: number; reps:number; kg:number }[];
  lastWorked?: string;
  previousVolume?: number;
  muscle: MuscleId;
  direct: number;
  indirect: number;
  fractional: number;
  target_min: number;
  target_max: number;
  heat: number; // 0..1
  alert: 'low' | 'ok' | 'high';
}

export interface StrengthSeries {
  feedback?: ReturnType<typeof import('@/engines/repFeedback').responseStats>;
  pending?: boolean;
  analysis?: ReturnType<typeof import('@/engines/insights').diagnose>;
  ex_id: string;
  name: string;
  points: ExerciseMemory['samples'];
  projection: { date: string; e1rm: number }[];
  slope_week: number;
}

export interface NutritionInsight {
  rapidLoss?: boolean;
  performanceAlert?: string;
  weekly_avg: { week: number; kg: number }[];
  rate_kg_week: number | null;
  rate_pct_week?: number;
  kcal_adjust: number;
  message: string;
}

export type Profile = Pick<UserPublic, 'weight_kg' | 'height_cm' | 'level'>;
export interface ProgressDTO {
  homeZones?: import('@/engines/homeActivity').HomeZone[];
  review?: import('@/engines/weekReview').WeekReview & {scheduled:number;covered:number};
  cardio?: ReturnType<typeof import('@/engines/cardio').cardiacInsights> & { name: string };
  profile: Profile;
  fatigue?: ReturnType<typeof import('@/engines/fatigue').fatigueSignals>;
  insights?: ReturnType<typeof import('@/engines/insights').trainingInsights>;
  week: number;
  volume: MuscleVolume[];
  streak: { date: string; status: Readiness | 'rest' }[];
  strength: StrengthSeries[];
  nutrition: NutritionInsight;
  summary: { done_sessions: number; total_sessions: number; fire_days: number; tired_days: number };
}

export interface PlanCardDTO {
  bodyweight?: boolean;
  archived?: boolean;
  id: string;
  title: string;
  description: string;
  weeks_total: number;
  active: boolean;
  finished?: boolean;
  current_week: number | null;
  goal?: PlanGoal;
}

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string; status?: number } };

export const emptyUserState = (): UserState => ({
  active_plan_id: null,
  plan_start_date: null,
  e1rm_map: {},
  custom_swaps: {},
  step_overrides: {},
  day_moves: {},
  deload_flag: false,
  deload_until: null,
  plan_history: [],
  body_weights: [],
});
