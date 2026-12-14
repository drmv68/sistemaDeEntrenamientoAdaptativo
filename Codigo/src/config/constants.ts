// TODAS las constantes del sistema. Prohibido usar números mágicos fuera de este archivo.
import type { Priority } from '@/types/contracts';

export const INDIRECT_WEIGHT = 0.5;

export const VOLUME_TARGETS: Record<Priority, { min: number; max: number; alert: number }> = {
  1: { min: 12, max: 16, alert: 18 },
  2: { min: 8, max: 12, alert: 14 },
  3: { min: 4, max: 8, alert: 10 },
};
export const DEFAULT_PRIORITY: Priority = 2;

export const E1RM_REP_CAP = 12;
export const EPLEY_DIVISOR = 30;

export const EWMA_ALPHA = 0.7;
export const SLOPE_WINDOW = 6;
export const SAMPLES_MAX = 12;

export const DROP_TOLERANCE = 0.97;
export const DROPS_FOR_DELOAD = 2;
export const WEEK_DROPS_FOR_DELOAD = 3;
export const DELOAD_SET_FACTOR = 0.6;
export const DELOAD_RIR_PLUS = 1;

export const PAIN_STOP = 2;
export const PAIN_LOAD_CUT = 0.1;
export const TECH_MIN_PROGRESS = 4;
export const TECH_CONSOLIDATE = 2;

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
  gain_min: 0.2,
  gain_max: 0.5,
  kcal_per_kg_week: 1100,
  clamp: 200,
  step: 50,
  min_weeks: 2,
} as const;

export const PROJECTION_WEEKS = 4;
export const STREAK_DAYS = 84;
export const BODY_WEIGHTS_MAX = 90;

export const CACHE_TTL_S = { holidays: 2592000, weather: 3600, media: 604800 } as const;
export const HOT_TEMP_C = 30;
export const DEFAULT_COORDS = { lat: 2.9273, lon: -75.2819 } as const; // Neiva
export const TIMEZONE = 'America/Bogota';

export const COOKIE_NAME = 'gym_session';
export const JWT_DAYS = 30;

export const QUEUE_KEY = 'gym.queue';
export const CACHE_PREFIX = 'gym.cache.';

export const TURN_HOURS = [7, 17] as const;
export const REMINDER_LEAD_MS = 15 * 60_000;
export function turnHour(key: string) {
  return key.endsWith('_pm') ? TURN_HOURS[1] : TURN_HOURS[0];
}
