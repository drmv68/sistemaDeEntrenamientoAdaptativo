// Datos simulados generados CON los motores reales (para /preview y F3 sin BD).
import { CATALOG_BY_ID, EXERCISE_CATALOG } from '@/config/exerciseCatalog';
import {
  AdaptiveEngine,
  BaselineEngine,
  NutritionEngine,
  PlainLanguageAdapter,
  ReadinessEngine,
  VolumeMatrixEngine,
} from '@/engines';
import type {
  ExerciseMemory,
  MuscleId,
  PlanItem,
  ProgressDTO,
  Readiness,
  SessionDTO,
  SessionItemDTO,
} from '@/types/contracts';

const MOCK_TODAY = '2026-12-14';

const MOCK_ITEMS: PlanItem[] = [
  { order: 1, ex_id: 'ext_triceps_overhead', sets: 3, rep_min: 8, rep_max: 12, rir: 2, rest_s: 90, tempo: '3-1-1-0', technique: 'normal' },
  { order: 2, ex_id: 'lateral_polea', sets: 4, rep_min: 12, rep_max: 15, rir: 2, rest_s: 60, tempo: '2-0-1-1', technique: 'normal' },
  { order: 3, ex_id: 'reverse_pec_deck', sets: 3, rep_min: 12, rep_max: 20, rir: 2, rest_s: 60, tempo: '2-1-1-0', technique: 'normal' },
  { order: 4, ex_id: 'press_inclinado_30', sets: 3, rep_min: 8, rep_max: 12, rir: 2, rest_s: 150, tempo: '3-1-1-0', technique: 'normal' },
  { order: 5, ex_id: 'pushdown_unilateral', sets: 2, rep_min: 10, rep_max: 15, rir: 1, rest_s: 75, tempo: '2-0-1-0', technique: 'myo_reps' },
];

const MOCK_MEMORIES: Record<string, ExerciseMemory> = {
  ext_triceps_overhead: {
    e1rm: 56.8,
    ewma: 55.4,
    slope: 1.2,
    sd: 1.1,
    last_kg: 42.5,
    last_reps: [12, 12, 12],
    last_rir: 2,
    last_pain: 0,
    last_tech: 5,
    drops_in_row: 0,
    samples: [
      { date: '2026-11-23', e1rm: 52.0 },
      { date: '2026-11-30', e1rm: 53.5 },
      { date: '2026-12-07', e1rm: 56.8 },
    ],
    updated: '2026-12-07',
  },
  press_inclinado_30: {
    e1rm: 35.1,
    ewma: 34.5,
    slope: 0.9,
    sd: 0.7,
    last_kg: 25,
    last_reps: [10, 9, 9],
    last_rir: 2,
    last_pain: 0,
    last_tech: 4,
    drops_in_row: 0,
    samples: [
      { date: '2026-11-23', e1rm: 32.5 },
      { date: '2026-11-30', e1rm: 33.8 },
      { date: '2026-12-07', e1rm: 35.1 },
    ],
    updated: '2026-12-07',
  },
};

export function getMockSession(): SessionDTO {
  const baseline = new BaselineEngine({ sex: 'M', weight_kg: 78, level: 'intermedio' });
  const adaptive = new AdaptiveEngine({ today: MOCK_TODAY });
  const readiness = new ReadinessEngine();

  const items: SessionItemDTO[] = MOCK_ITEMS.map((plan) => {
    const ex = CATALOG_BY_ID.get(plan.ex_id)!;
    const mem = MOCK_MEMORIES[plan.ex_id];
    const base = baseline.compute({ exercise: ex, memory: mem, target: { reps: plan.rep_min, rir: plan.rir } });
    const prediction = adaptive.predict(plan, mem, base.kg, {
      is_deload: false,
      step_kg: ex.step_kg,
      substitutes: ex.meta_obj.substitutes,
    });
    const chip = (Object.entries(ex.meta_obj.muscles).find(([, w]) => w === 1)?.[0] ?? 'pecho_medio') as MuscleId;
    const l2 = PlainLanguageAdapter.layer2(plan, ex, mem);

    return {
      ex_id: ex.id,
      original_ex_id: ex.id,
      name: ex.name,
      chip,
      plan,
      prediction,
      step_kg: ex.step_kg,
      layer1: { tip: PlainLanguageAdapter.layer1(plan, ex), media_query: ex.meta_obj.media_query },
      layer2: { ...l2, e1rm: mem?.e1rm ?? null },
      substitutes: ex.meta_obj.substitutes
        .map((id) => CATALOG_BY_ID.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((s) => ({ id: s.id, name: s.name })),
      done: [],
    };
  });

  const r = readiness.compute({
    checkin: { sleep_h: 7.5, energy: 4, pain: 0 },
    perf: [{ session_e1rm: 56.8, ewma_prev: 54.0, sd: 1.1 }],
  });

  baseline.dispose();
  adaptive.dispose();
  readiness.dispose();

  return {
    date: MOCK_TODAY,
    week: 2,
    weeks_total: 8,
    day_key: 'lun_am',
    day_label: 'Lunes · Mañana',
    sibling_days: ['lun_am', 'lun_pm'],
    is_deload: false,
    status: r.status,
    editable: true,
    items,
    extras: {},
    plan_finished: false,
  };
}

export function getMockProgress(): ProgressDTO {
  const volEng = new VolumeMatrixEngine({
    exercises: EXERCISE_CATALOG,
    priority: { triceps: 1, delt_lat: 1, delt_post: 1, biceps: 1, pecho_sup: 2, cuadriceps: 3 },
  });
  const adaptive = new AdaptiveEngine({ today: MOCK_TODAY });
  const nutrition = new NutritionEngine();

  const volume = volEng.compute({
    ext_triceps_overhead: 6,
    pushdown_unilateral: 4,
    lateral_polea: 8,
    reverse_pec_deck: 6,
    press_inclinado_30: 6,
    jalon_ancho: 6,
    remo_maquina: 6,
    curl_inclinado: 6,
    hack_squat: 4,
    curl_femoral_sentado: 4,
    gemelo_prensa: 4,
  });

  const mem = MOCK_MEMORIES.ext_triceps_overhead!;
  const strength = [
    {
      ex_id: 'ext_triceps_overhead',
      name: 'Extensión de tríceps sobre la cabeza',
      points: mem.samples,
      projection: adaptive.project(mem, 4),
      slope_week: mem.slope,
    },
  ];

  const streakPattern: (Readiness | 'rest')[] = [
    'solid', 'solid', 'fire', 'rest', 'solid', 'tired', 'rest',
    'fire', 'solid', 'fire', 'rest', 'solid', 'solid', 'rest',
  ];
  const streak = Array.from({ length: 84 }, (_, i) => ({
    date: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
    status: streakPattern[i % streakPattern.length]!,
  }));

  const nut = nutrition.compute({
    goal:'muscle',weight_kg:78.2,
    start_date: '2026-11-23',
    body_weights: [
      { date: '2026-11-23', kg: 77.6 },
      { date: '2026-11-30', kg: 77.9 },
      { date: '2026-12-07', kg: 78.2 },
    ],
  });

  volEng.dispose();
  adaptive.dispose();
  nutrition.dispose();

  return {
    profile:{weight_kg:78.2,height_cm:180,level:'intermedio'},
    week: 2,
    volume,
    streak,
    strength,
    nutrition: nut,
    summary: { done_sessions: 11, total_sessions: 12, fire_days: 4, tired_days: 1 },
  };
}
