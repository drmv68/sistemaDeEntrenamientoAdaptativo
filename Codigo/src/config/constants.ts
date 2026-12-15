// TODAS las constantes del sistema. Prohibido usar números mágicos fuera de este archivo.
import type { Priority } from '@/types/contracts';

export const INDIRECT_WEIGHT = 0.5;

export const VOLUME_TARGETS: Record<Priority, { min: number; max: number; alert: number }> = {
  1: { min: 12, max: 16, alert: 18 },
  2: { min: 8, max: 12, alert: 14 },
  3: { min: 4, max: 8, alert: 10 },
};
export const DEFAULT_PRIORITY: Priority = 2;

export const E1RM_REP_CAP = 30;
export const EPLEY_LINEAR = 12;
export const EPLEY_DAMPING = 8;
export const INFERENCE_MAX_REPS = 25;
export const BOOST_COOLDOWN_DAYS = 14;
export const TRANSFER = { min: 0.65, max: 1.55, referenceReps: 9, referenceRir: 2 } as const;
export const EPLEY_DIVISOR = 30;

export const EWMA_ALPHA = 0.7;
export const SLOPE_WINDOW = 6;
export const SAMPLES_MAX = 12;

export const DROP_TOLERANCE = 0.97;
export const DROPS_FOR_DELOAD = 2;
export const WEEK_DROPS_FOR_DELOAD = 3;
export const DELOAD_SET_FACTOR = 0.6;
export const DELOAD_RIR_PLUS = 1;

export const PAIN_SHIFT_REPS = 2;
export const PAIN_STOP = 3;
export const PAIN_LOAD_CUT = 0.1;
export const TECH_MIN_PROGRESS = 4;
export const TECH_CONSOLIDATE = 2;

export const YUYU_ACCOUNT_ID = '1002';

export const GOAL_PROFILES = {
  muscle: {
    label: 'Ganar músculo',
    short: 'Hipertrofia equilibrada · progresa reps, peso y volumen si te estancas.',
    allow_volume_boost: true,
    rep_bias: 0,
    rir_floor: 0,
    deload_cut_sets: false,
  },
  cut: {
    label: 'Adelgazar / Definir',
    short: 'Conserva tu fuerza y masa muscular · volumen controlado sin sobrecargarte.',
    allow_volume_boost: false,
    rep_bias: 0,
    rir_floor: 1,
    deload_cut_sets: true,
  },
  strength: {
    label: 'Ganar fuerza',
    short: 'Prioriza subir kilos con buena técnica · protege el sistema nervioso sin abusar del fallo.',
    allow_volume_boost: false,
    rep_bias: -2,
    rir_floor: 1,
    deload_cut_sets: false,
  },
  balance: {
    label: 'Equilibrio y salud',
    short: 'Progreso constante, seguro y sostenible · prioridad a articulaciones sanas.',
    allow_volume_boost: false,
    rep_bias: 1,
    rir_floor: 2,
    deload_cut_sets: false,
  },
} as const;

export const DEFAULT_WARMUP_ITEMS = [
  { id: 'w-dominadas', ex_id: 'dominadas_asistidas', name: 'Dominadas', sets: 2, note: 'Activación de espalda y escápulas' },
  { id: 'w-fondos', ex_id: 'fondos_maquina', name: 'Fondos', sets: 2, note: 'Activación de empuje y hombros' },
  { id: 'w-abdomen', ex_id: 'crunch_polea', name: 'Abdomen / Core', sets: 2, note: 'Estabilidad central antes de cargar' },
] as const;

export const CHECKIN_DEFAULTS = { sleep_h: 7, energy: 3, pain: 0 } as const;
export const SET_DEFAULTS = { pain: 0, tech: 4 } as const;

export const READINESS_W = { sleep: 0.45, energy: 0.35, pain: 0.2 } as const;
export const READINESS_MIX = { recovery: 0.6, performance: 0.4 } as const;
export const READINESS_CUT = { fire: 0.75, solid: 0.5 } as const;
export const SLEEP_TARGET_H = 8;
export const Z_SCALE = 4; // perfScore = 0.5 + mean(z)/Z_SCALE
export const SD_FLOOR_RATIO = 0.01;

export const SEX_FACTOR = { M: 1, F: 0.65 } as const;
export const LEVEL_FACTOR = { novato: 0.75, intermedio: 1, avanzado: 1.2 } as const;

export const STEP_OPTIONS = [0.5, 1, 1.25, 2, 2.5, 5, 10] as const;
export const REST_DEFAULT = { isolation: 75, compound: 150 } as const;
export const REST_MIN = 60;

export const EDIT_WINDOW_H = 24;

export const NUTRITION = {
  // Porcentaje de peso corporal por semana.
  rates: {
    muscle: [0.25, 0.50],
    strength: [0.15, 0.35],
    cut: [-0.80, -0.40],
    balance: [-0.15, 0.15],
  },
  kcal_per_kg_week: 1100,
  clamp: 200,
  step: 50,
  min_weeks: 2,
} as const;

export const PROJECTION_WEEKS = 4;
export const STREAK_DAYS = 84;
export const BODY_WEIGHTS_MAX = 90;

export const CACHE_TTL_S = { holidays: 2592000, media: 604800 } as const;
export const TIMEZONE = 'America/Bogota';

export const COOKIE_NAME = 'gym_session';
export const JWT_DAYS = 30;

export const QUEUE_KEY = 'gym.queue';
export const CACHE_PREFIX = 'gym.cache.';

export const TURN_HOURS = [7, 17] as const;
export function turnHour(key: string) {
  return key.endsWith('_pm') ? TURN_HOURS[1] : TURN_HOURS[0];
}
