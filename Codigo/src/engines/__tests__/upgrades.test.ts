import { describe, expect, it } from 'vitest';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import {
  AdaptiveEngine,
  EffortInferenceEngine,
  ScheduleAdvisorEngine,
} from '@/engines';
import { fatigueSignals } from '@/engines/fatigue';
import { trainingInsights } from '@/engines/insights';
import { weeklySummary } from '@/engines/summary';
import { resolveWeekTurns } from '@/lib/calendar';
import { buildWeekIcs } from '@/lib/googleCalendar';
import { firstName, greetingForHour, resolveGreeting } from '@/lib/greeting';
import type { ExerciseMemory, Plan, PlanItem, SessionLog, SetLog, TurnMove } from '@/types/contracts';

const baseItem = (over: Partial<PlanItem> = {}): PlanItem => ({
  order: 1,
  ex_id: 'press_inclinado_30',
  sets: 3,
  rep_min: 8,
  rep_max: 12,
  rir: 2,
  rest_s: 120,
  tempo: null,
  technique: 'normal',
  ...over,
});

const makeSet = (over: Partial<SetLog> = {}): SetLog => ({
  id: 's-' + Math.random(),
  ex_id: 'press_inclinado_30',
  set_idx: 1,
  kg: 40,
  reps: 10,
  rir: 2,
  effort_reported: false,
  pain: 0,
  tech: 4,
  done_at: '2026-12-14T10:00:00Z',
  ...over,
});

describe('EffortInferenceEngine — RIR automático, memoria global y reglas de dolor/objetivo', () => {
  const eng = new EffortInferenceEngine();

  it('infiere cercanía al fallo cuando caen repeticiones con mismo peso ([12, 12, 9]) sin pedir RIR manual', () => {
    const sets = [
      makeSet({ set_idx: 1, kg: 50, reps: 12 }),
      makeSet({ set_idx: 2, kg: 50, reps: 12 }),
      makeSet({ set_idx: 3, kg: 50, reps: 9 }),
    ];
    const out = eng.compute({ sets, item: baseItem() });
    expect(out.rep_drop_pct).toBe(25);
    expect(out.inferred_rir).toBeLessThanOrEqual(0.5);
    expect(out.near_failure).toBe(true);
  });

  it('adapta overrides dispersos: ignora dolor 1, desplaza reps en dolor 2, y respeta objetivo muscle vs cut', () => {
    const item = baseItem({ sets: 3, rep_min: 6, rep_max: 8 });
    const mem: ExerciseMemory = {
      e1rm: 60,
      ewma: 60,
      slope: 0,
      sd: 0.2,
      last_kg: 50,
      last_reps: [8, 8, 8],
      last_rir: 2,
      last_pain: 0,
      last_tech: 4,
      drops_in_row: 0,
      stagnant_sessions: 3,
      samples: [{ date: '2026-12-14', e1rm: 60 }],
      updated: '2026-12-14',
    };

    // Dolor 1: no cambia rango ni crea override forzado por dolor
    const pain1Sets = [makeSet({ pain: 1 }), makeSet({ set_idx: 2, pain: 1 }), makeSet({ set_idx: 3, pain: 1 })];
    const cutPain1 = eng.adaptOverride({
      goal: 'cut',
      baseItem: item,
      effectiveItem: item,
      memory: mem,
      sets: pain1Sets,
      date: '2026-12-14',
    });
    expect(cutPain1).toBeUndefined();

    // Dolor 2: sube rango +2/+3 reps
    const pain2Sets = [makeSet({ pain: 2 }), makeSet({ set_idx: 2, pain: 2 }), makeSet({ set_idx: 3, pain: 2 })];
    const ovPain2 = eng.adaptOverride({
      goal: 'muscle',
      baseItem: item,
      effectiveItem: item,
      memory: mem,
      sets: pain2Sets,
      date: '2026-12-14',
    });
    expect(ovPain2).toMatchObject({ rep_min: 8, rep_max: 11, source: 'auto' });

    // Objetivo Ganar músculo con estancamiento y dolor 0 -> suma +1 serie; Adelgazar -> NO suma series
    const cleanSets = [makeSet(), makeSet({ set_idx: 2 }), makeSet({ set_idx: 3 })];
    const muscleBoost = eng.adaptOverride({
      goal: 'muscle',
      baseItem: item,
      effectiveItem: item,
      memory: mem,
      sets: cleanSets,
      volumeAlert: 'ok',
      date: '2026-12-14',
    });
    expect(muscleBoost?.sets).toBe(4);

    const cutNoBoost = eng.adaptOverride({
      goal: 'cut',
      baseItem: item,
      effectiveItem: item,
      memory: mem,
      sets: cleanSets,
      volumeAlert: 'ok',
      date: '2026-12-14',
    });
    expect(cutNoBoost).toBeUndefined();
  });

  it('permite dolor 1 sin bloquear progresión en AdaptiveEngine e ignora dolor > 3', () => {
    const adaptive = new AdaptiveEngine({ today: '2026-12-14', goal: 'muscle' });
    const mem: ExerciseMemory = {
      e1rm: 60,
      ewma: 60,
      slope: 0.5,
      sd: 0.5,
      last_kg: 40,
      last_reps: [12, 12, 12],
      last_rir: 2,
      inferred_rir: 2,
      last_pain: 1,
      last_tech: 4,
      drops_in_row: 0,
      samples: [{ date: '2026-12-07', e1rm: 60 }],
      updated: '2026-12-07',
    };
    const ctx = { is_deload: false, step_kg: 2.5, substitutes: ['press_pecho_maquina'] };
    expect(adaptive.predict(baseItem(), mem, 40, ctx).action).toBe('up');
    expect(adaptive.predict(baseItem(), { ...mem, last_pain: 4 }, 40, ctx).action).toBe('up');
    expect(adaptive.predict(baseItem(), { ...mem, last_pain: 3 }, 40, ctx)).toMatchObject({
      action: 'cut_pain',
      swap_to: 'press_pecho_maquina',
    });
  });
});

describe('ScheduleAdvisorEngine y resolveWeekTurns — prioridad Intercambiar > Doble > Unir', () => {
  const pushItem = baseItem({ ex_id: 'press_inclinado_30', sets: 4 });
  const triItem = baseItem({ ex_id: 'ext_triceps_overhead', sets: 4 });
  const legItem = baseItem({ ex_id: 'prensa_45', sets: 4 });

  const plan: Plan = {
    id: 'test-plan',
    title: 'Plan Prueba',
    weeks_total: 4,
    plan_obj: {
      description: '',
      deload_weeks: [],
      priority: { triceps: 1 },
      schedule: { '1': ['lun_am', 'lun_pm'], '2': ['mar'], '5': ['vie'] },
      weeks: { '1': { lun_am: [pushItem], lun_pm: [triItem], mar: [legItem], vie: [pushItem, triItem] } },
    },
  };

  it('prioriza Intercambiar sobre Doble jornada y marca Unir como riesgoso si chocan músculos o excede 90 min', () => {
    const advisor = new ScheduleAdvisorEngine({
      exercises: new Map(CATALOG_BY_ID),
      intervalSec: 180,
      shifts: [
        { turn: 'AM', sessions: 4, fire: 3 },
        { turn: 'PM', sessions: 4, fire: 1 },
      ],
      hasLateFatigue: true,
    });
    const out = advisor.compute({
      from_date: '2026-12-14',
      from_key: 'lun_am',
      week: [
        {
          date: '2026-12-14',
          turns: [
            { key: 'lun_am', label: 'Lunes · Mañana', started: false, slot: 'am', items: [pushItem, triItem] },
            { key: 'lun_pm', label: 'Lunes · Tarde', started: false, slot: 'pm', items: [legItem] },
          ],
        },
        { date: '2026-12-15', turns: [] },
        {
          date: '2026-12-18',
          turns: [
            {
              key: 'vie',
              label: 'Viernes',
              started: false,
              items: [pushItem, triItem, baseItem({ ex_id: 'elev_laterales_manc', sets: 4 })],
            },
          ],
        },
      ],
    });

    // Permite intercambiar AM <-> PM en el mismo lunes
    const sameDay = out.candidates.find((c) => c.is_same_day);
    expect(sameDay?.modes[0]?.mode).toBe('swap');

    // En viernes ocupado: orden estricto swap -> double -> merge, y merge marcado como riesgoso
    const fri = out.candidates.find((c) => c.date === '2026-12-18')!;
    expect(fri.modes.map((m) => m.mode)).toEqual(['swap', 'double', 'merge']);
    expect(fri.modes[0]?.recommended).toBe(true);
    expect(fri.modes[2]?.risk).toBe('high');
    // Sugerencia AM/PM existe como texto opcional
    expect(fri.modes[1]?.slot_suggestion?.note).toContain('Sugerencia opcional');
  });

  it('resolveWeekTurns soporta swap AM<->PM, doble jornada y fusión deduplicada', () => {
    const moves: TurnMove[] = [
      {
        id: 'm1',
        week_monday: '2026-12-14',
        from_date: '2026-12-14',
        from_key: 'lun_am',
        to_date: '2026-12-14',
        to_key: 'lun_pm',
        mode: 'swap',
      },
      {
        id: 'm2',
        week_monday: '2026-12-14',
        from_date: '2026-12-15',
        from_key: 'mar',
        to_date: '2026-12-18',
        to_key: 'vie',
        mode: 'merge',
      },
    ];
    const resolved = resolveWeekTurns(plan, '2026-12-14', {}, moves);
    expect(resolved.get('2026-12-14')?.map((t) => [t.key, t.slot])).toEqual([
      ['lun_pm', 'am'],
      ['lun_am', 'pm'],
    ]);
    expect(resolved.get('2026-12-15')).toEqual([]);
    expect(resolved.get('2026-12-18')?.[0]).toMatchObject({
      key: 'vie',
      merged: true,
      source_keys: ['vie', 'mar'],
    });
  });
});

describe('Protección ML (retroactive / merged), saludo y recordatorios Google Calendar 15 min', () => {
  it('excluye sesiones retroactivas y unidas de fatiga, tiempos de descanso y duración en minutos', () => {
    const retroLog: SessionLog = {
      id: 'l1',
      user_id: '1001',
      plan_id: 'p1',
      session_date: '2026-12-14',
      week_num: 1,
      day_key: 'lun_am',
      status: 'solid',
      closed_at: '2026-12-14T12:00:00Z',
      log_obj: {
        retroactive: true,
        merged: true,
        sets: [
          makeSet({ set_idx: 1, done_at: '2026-12-14T12:00:00Z' }),
          makeSet({ set_idx: 2, done_at: '2026-12-14T12:02:00Z' }),
        ],
        checkin: { sleep_h: 7, energy: 4, pain: 0 },
        swaps: {},
      },
    };
    expect(weeklySummary(retroLog, []).minutes).toBeNull();
    expect(trainingInsights([retroLog], 1)).toMatchObject({ adherence: 100, interval: null });
    expect(fatigueSignals([retroLog, retroLog, retroLog], [])).toEqual([]);
  });

  it('saluda por hora de Bogotá por defecto y se personaliza al activar ubicación', () => {
    expect(firstName('Daniel Mosquera')).toBe('Daniel');
    expect(greetingForHour(8)).toBe('Buenos días');
    expect(greetingForHour(15)).toBe('Buenas tardes');
    expect(greetingForHour(21)).toBe('Buenas noches');
    const def = resolveGreeting('Yuyu', { enabled: false }, new Date('2026-12-15T14:00:00Z')); // 9 AM Bogotá
    expect(def).toEqual({ phrase: 'Buenos días, Yuyu', zoneLabel: 'Bogotá', personalized: false });
    const custom = resolveGreeting(
      'Yuyu',
      { enabled: true, timeZone: 'Europe/Madrid', label: 'Madrid' },
      new Date('2026-12-15T14:00:00Z'), // 15:00 Madrid
    );
    expect(custom).toEqual({ phrase: 'Buenas tardes, Yuyu', zoneLabel: 'Madrid', personalized: true });
  });

  it('genera archivo .ics con alarma nativa 15 min antes (VALARM -PT15M)', () => {
    const ics = buildWeekIcs([
      {
        date: '2026-12-15',
        turns: [{ key: 'mar', label: 'Martes', exercises: ['Prensa 45°'] }],
      },
    ]);
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT15M');
    expect(ics).toContain('Prensa 45°');
  });

  it('detecta caída intraserie en el bloque de trabajo incluso tras una S1 de aproximación y protege en definición', () => {
    const eng = new EffortInferenceEngine();
    const sets = [
      makeSet({ set_idx: 1, kg: 35, reps: 12 }),
      makeSet({ set_idx: 2, kg: 50, reps: 12 }),
      makeSet({ set_idx: 3, kg: 50, reps: 9 }),
    ];
    const out = eng.compute({ sets, item: baseItem() });
    expect(out.rep_drop_pct).toBe(25);
    expect(out.near_failure).toBe(true);

    // En objetivo Adelgazar (deload_cut_sets), cansancio + fatiga moderada recorta 1 serie etiquetada al objetivo
    const mem: ExerciseMemory = {
      e1rm: 65,
      ewma: 65,
      slope: 0,
      sd: 0.2,
      last_kg: 50,
      last_reps: [12, 10, 9],
      last_rir: 1,
      last_pain: 0,
      last_tech: 3,
      drops_in_row: 0,
      samples: [{ date: '2026-12-14', e1rm: 65 }],
      updated: '2026-12-14',
    };
    const cutOv = eng.adaptOverride({
      goal: 'cut',
      baseItem: baseItem({ sets: 3 }),
      effectiveItem: baseItem({ sets: 3 }),
      memory: mem,
      sets: [
        makeSet({ set_idx: 1, kg: 50, reps: 11, tech: 3 }),
        makeSet({ set_idx: 2, kg: 50, reps: 10, tech: 3 }),
        makeSet({ set_idx: 3, kg: 50, reps: 9, tech: 3 }),
      ],
      checkin: { sleep_h: 5.5, energy: 2, pain: 0 },
      date: '2026-12-14',
    });
    expect(cutOv).toMatchObject({ sets: 2, goal: 'cut', source: 'auto' });

    // En objetivo Equilibrio (rir_floor = 2), exige RIR >= 2 para subir peso aunque el plan pida RIR 1
    const balEng = new AdaptiveEngine({ today: '2026-12-14', goal: 'balance' });
    const pred = balEng.predict(
      baseItem({ rir: 1, rep_min: 10, rep_max: 12 }),
      { ...mem, last_kg: 50, last_reps: [12, 12, 12], last_rir: 1, inferred_rir: 1, last_tech: 5 },
      50,
      { is_deload: false, step_kg: 2.5, substitutes: [] },
    );
    expect(pred.action).not.toBe('up');
    expect(pred.rir).toBe(2);
  });
});
