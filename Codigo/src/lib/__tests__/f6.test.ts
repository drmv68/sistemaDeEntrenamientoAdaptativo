import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({ readSession: async () => ({ sub: 'dani' }) }));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { parseAndValidateExcel } from '@/lib/excelPlanParser';
import { api } from '@/lib/apiClient';
import type { Plan, SessionLog, UserPublic } from '@/types/contracts';
import { emptyUserState } from '@/types/contracts';

const vacBuf = readFileSync(join(process.cwd(), 'data', 'plans', 'vacacional_8s.xlsx'));
const vacParsed = parseAndValidateExcel(vacBuf, CATALOG_BY_ID);
const vacPlan: Plan = vacParsed.plan!;
const mergedExercises = new Map([
  ...CATALOG_BY_ID.entries(),
  ...vacParsed.exercises.map((e) => [e.id, e] as const),
]);

const mockUser: UserPublic = {
  id: 'dani',
  name: 'Daniel',
  sex: 'M',
  weight_kg: 78,
  height_cm: 180,
  level: 'intermedio',
  state_obj: {
    ...emptyUserState(),
    active_plan_id: vacPlan.id,
    plan_start_date: '2026-12-14',
    body_weights: [
      { date: '2026-12-14', kg: 77.6 },
      { date: '2026-12-21', kg: 77.9 },
      { date: '2026-12-28', kg: 78.2 },
    ],
  },
};

let storedLogs: SessionLog[] = [];
let savedState = mockUser.state_obj;

vi.mock('@/services/userRepo', () => ({
  userRepo: {
    getPublic: vi.fn(async () => ({ ...mockUser, state_obj: savedState })),
    saveState: vi.fn(async (_id: string, next) => {
      savedState = next;
    }),
    getLogs: vi.fn(async (_id: string, opts?: { offset?: number }) =>
      structuredClone(
        opts?.offset === undefined ? storedLogs : storedLogs.slice(opts.offset, opts.offset + 250),
      ),
    ),
    commitClose: vi.fn(
      async (input: Parameters<typeof import('@/services/userRepo').userRepo.commitClose>[0]) => {
        const { log, changes } = input;
        const outcome = changes
          ? 'applied'
          : savedState.receipts?.includes(log.log_obj.receipt!)
            ? 'replay'
            : 'history';
        const full = {
          ...log,
          id: log.id ?? crypto.randomUUID(),
          log_obj: {
            ...log.log_obj,
            history_only: outcome === 'history',
            sync_rev: (log.log_obj.sync_rev ?? 0) + 1,
          },
        };
        storedLogs = [full, ...storedLogs.filter((l) => l.id !== full.id)];
        if (changes) savedState = { ...savedState, ...changes };
        return outcome;
      },
    ),
    upsertLog: vi.fn(async (log: Omit<SessionLog, 'id'> & { id?: string }) => {
      const full: SessionLog = {
        ...log,
        log_obj: { ...log.log_obj, sync_rev: (log.log_obj.sync_rev ?? 0) + 1 },
        id: log.id ?? crypto.randomUUID(),
      };
      storedLogs = [
        full,
        ...storedLogs.filter((l) => !(l.session_date === full.session_date && l.day_key === full.day_key)),
      ];
      return full;
    }),
    getExercises: vi.fn(async () => new Map(mergedExercises)),
    getPlanOverrides: vi.fn(async () => null),
    savePlanOverrides: vi.fn(async () => {}),
  },
}));

vi.mock('@/services/planService', () => ({
  planService: {
    getPlan: vi.fn(async () => vacPlan),
  },
}));

vi.mock('@/services/externalService', () => ({
  externalService: {
    getHolidayForDate: vi.fn(async () => null),
    getExerciseMedia: vi.fn(async () => null),
  },
}));

import { sessionService } from '@/services/sessionService';
import { progressService } from '@/services/progressService';

describe('F6 — sessionService, progressService & apiClient', () => {
  it('importa solo las series elegidas del archivo de actividad del SDK Garmin y espera al cierre', async () => {
    const { watchService } = await import('@/services/watchService');
    const { bytes } = await watchService.exportFit('dani');
    await expect(watchService.previewFitImport('dani', bytes)).rejects.toMatchObject({ code: 'invalid_fit' });
    expect(storedLogs).toHaveLength(0);
    const bytes_base64 =
      'DgLnUlAAAAAuRklUaS5AAAAAAAMAAQIBAoQEBIYABAEAnKqCRUEAAOEABAUBAgQChAMChP4EhgEB6AMJANiqgkVCAAASAAQCBIYIBIYQAQIRAQICnKqCRcDUAQCXrIOj';
    const preview = await watchService.previewFitImport('dani', Buffer.from(bytes_base64, 'base64'));
    expect(preview.measurements).toMatchObject([{ kg: 62.5, reps: 9 }]);
    const snap = (await watchService.getState('dani')).snapshot;
    const ex_id = snap.exercises[0]!.ex_id;
    const input = {
      date: snap.date,
      day_key: snap.day_key,
      run_id: snap.run_id,
      bytes_base64,
      selections: [{ id: preview.measurements[0]!.id, ex_id }],
    };
    await expect(watchService.confirmImport('dani', { ...input, selections: [] })).rejects.toMatchObject({
      code: 'fit_selection',
    });
    await watchService.confirmImport('dani', input);
    await watchService.confirmImport('dani', input);
    expect(storedLogs[0]?.log_obj.sets).toMatchObject([
      {
        kg: 62.5,
        source: 'watch_import',
        confirmed: true,
        tech: null,
        pain: null,
        confidence_level: 'import_confirmed',
      },
    ]);
    expect(savedState.e1rm_map).toEqual({});
    await sessionService.close('dani', input);
    expect(Object.keys(savedState.e1rm_map)).toEqual([ex_id]);
  });
  it('confirma por evento, aísla turnos y no cierra si hubo huecos', async () => {
    const { watchService } = await import('@/services/watchService');
    const { snapshot } = await watchService.getState('dani');
    const scope = {
      date: snapshot.date,
      day_key: snapshot.day_key,
      session_id: snapshot.session_id!,
      run_id: snapshot.run_id,
      device_id: 'w1',
      recorded_at: '2026-12-14T13:01:00Z',
    };
    const first = {
      ...scope,
      event_id: '1',
      type: 'set' as const,
      confirmed: true as const,
      set: {
        id: 'a',
        ex_id: snapshot.exercises[0]!.ex_id,
        set_idx: 1,
        kg: 30,
        reps: 10,
        pain: 0 as const,
        tech: 4 as const,
        rir: 1,
        done_at: scope.recorded_at,
      },
    };
    const { receipts } = await watchService.applyBatch('dani', [
      first,
      { ...first, event_id: '2', set: { ...first.set, set_idx: 3, id: 'b' } },
      { ...scope, event_id: '3', revision: 2, type: 'close' },
      { ...first, session_id: 'otra', event_id: '4' },
    ]);
    expect(receipts.map((r) => r.ok)).toEqual([true, false, false, false]);
    expect(storedLogs[0]?.closed_at).toBeNull();
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(1);
    expect(savedState.e1rm_map).toEqual({});
  });
  it('agrupa altas consecutivas del mismo ejercicio con un recibo por serie y una sola escritura', async () => {
    const { watchService } = await import('@/services/watchService');
    const { userRepo } = await import('@/services/userRepo');
    const { snapshot } = await watchService.getState('dani');
    const exercise = snapshot.exercises.find((e) => e.target_sets >= 2)!;
    vi.mocked(userRepo.upsertLog).mockClear();
    const events = [1, 2].map((i) => ({
      type: 'set' as const,
      event_id: String(i),
      device_id: 'W',
      confirmed: true as const,
      recorded_at: '2026-12-14T14:00:00Z',
      date: snapshot.date,
      run_id: snapshot.run_id,
      session_id: snapshot.session_id!,
      day_key: snapshot.day_key,
      set: {
        id: String(i),
        set_idx: i,
        kg: 42.5,
        reps: 8,
        ex_id: exercise.ex_id,
        done_at: '2026-12-14T14:0' + i + ':00Z',
        rir: 1,
        tech: 4 as const,
        pain: 0 as const,
      },
    }));
    expect((await watchService.applyBatch('dani', events)).receipts.map((r) => r.ok)).toEqual([true, true]);
    expect(userRepo.upsertLog).toHaveBeenCalledTimes(1);
    await watchService.applyBatch('dani', events);
    expect(userRepo.upsertLog).toHaveBeenCalledTimes(1);
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(2);
  });
  it('guarda recuperación sin reabrir la sesión ni recalcular fuerza', async () => {
    const session = await sessionService.getToday('dani');
    const scope = { date: session.date, day_key: session.day_key, run_id: session.run_id! };
    const ex_id = session.items[0]!.ex_id;
    const set = {
      id: 'p',
      ex_id,
      set_idx: 1,
      kg: 50,
      reps: 9,
      pain: 0 as const,
      tech: 4 as const,
      rir: 1,
      done_at: new Date().toISOString(),
      hr_avg: 154,
      hr_peak: 160,
    };
    await sessionService.saveSet('dani', { ...scope, set });
    await sessionService.close('dani', scope);
    const before = structuredClone(savedState);
    const payload = { ...scope, id: set.id, done_at: set.done_at, value: { end: 160, s60: 126 } };
    expect(await sessionService.saveRecovery('dani', payload)).toEqual({ saved: true });
    expect(await sessionService.saveRecovery('dani', payload)).toEqual({ saved: false });
    expect(savedState).toEqual(before);
    expect((await progressService.get('dani')).cardio?.latest).toEqual(payload.value);
    const progressRoute = await import('@/app/api/progress/route');
    const result = await progressRoute.GET(
      new Request('https://example.org/api/progress?audit_exercise=' + ex_id),
    );
    expect((await result.json()).data).toMatchObject({ preview: true, delta: 0 });
    expect(savedState).toEqual(before);
  });
  it('valida la cuenta y el ciclo del reloj y conserva una sola serie con la hora original', async () => {
    const watch = await import('@/app/api/watch/route');
    const ex = (await sessionService.getToday('dani')).items[0]!;
    const set = {
      id: 'w',
      ex_id: ex.ex_id,
      set_idx: 1,
      kg: 30,
      reps: 9,
      tech: 4,
      pain: 0,
      rir: 0,
      done_at: new Date().toISOString(),
    };
    const event = {
      action: 'set',
      confirmed: true,
      run_id: vacPlan.id,
      date: '2026-12-14',
      day_key: 'lun_am',
      set,
    };
    const send = async (body: unknown, account = 'dani') =>
      (
        await watch.PATCH(
          new Request('https://example.org/api/watch', {
            method: 'PATCH',
            headers: { 'x-gym-account': account },
            body: JSON.stringify(body),
          }),
        )
      ).status;
    expect(await send({ ...event, confirmed: undefined })).toBe(400);
    expect(await send({ ...event, set: { ...set, done_at: '2026-12-13T18:00:00Z' } })).toBe(400);
    expect(await send({ ...event, confirmed: false })).toBe(400);
    expect(await send({ ...event, set: { ...set, confirmed: false } })).toBe(400);
    expect(await send({ ...event, set: { ...set, source: 'watch_import' } })).toBe(400);
    expect(await send(event, 'otra')).toBe(409);
    expect(await send(event, '')).toBe(400);
    expect(await send({ ...event, run_id: 'antiguo' })).toBe(409);
    expect(await send({ ...event, action: 'close' })).toBe(400);
    expect(storedLogs).toHaveLength(0);
    expect(await send(event)).toBe(200);
    expect(await send(event)).toBe(200);
    expect(
      await send({ ...event, set: { ...set, revision: 1, kg: 32, done_at: '2026-12-14T17:00:00Z' } }),
    ).toBe(200);
    expect(storedLogs[0]?.log_obj.sets).toMatchObject([
      {
        kg: 32,
        done_at: set.done_at,
        rir: ex.prediction.rir,
        tech: null,
        pain: null,
        confidence_level: 'watch_confirmed',
      },
    ]);
    expect(await send(event)).toBe(409);
    expect(await send({ ...event, set: { ...set, id: 'gap', set_idx: 3 } })).toBe(409);
    expect(storedLogs[0]?.log_obj.sync_rev).toBe(2);
    const current = (await sessionService.getToday('dani')).items[0]!;
    expect(current.done.at(-1)?.kg).toBe(32);
    expect(current.prediction.kg).toBe(ex.prediction.kg);
  });
  it('separa máquinas y pesos al cambiar después de iniciar, incluso al corregir la máquina anterior', async () => {
    const turn = { date: '2026-12-14', day_key: 'lun_am', run_id: vacPlan.id };
    const read = async () => (await sessionService.getToday('dani')).items;
    const orig = (await read()).find(
      (i) => i.substitutes.length && i.plan.technique === 'normal' && i.prediction.sets > 1,
    )!;
    expect(orig).toBeDefined();
    const from = orig.ex_id,
      to = orig.substitutes[0]!.id;
    const set = {
      id: 'a',
      ex_id: from,
      set_idx: 1,
      kg: 20,
      reps: 9,
      tech: 4 as const,
      pain: 0 as const,
      rir: 2,
      done_at: new Date().toISOString(),
    };
    savedState.e1rm_map[to] = {
      updated: '2026-12-07',
      last_kg: 77,
      last_reps: [8],
      last_tech: 4,
      last_pain: 0,
      last_complete: false,
      last_rir: 2,
      samples: [],
      ewma: 95,
      e1rm: 95,
      sd: 0,
      slope: 0,
      drops_in_row: 0,
    };
    await sessionService.saveSet('dani', { ...turn, set });
    await expect(sessionService.switchEquipment('dani', { ...turn, from, to: 'nada' })).rejects.toMatchObject(
      { code: 'swap_not_allowed' },
    );
    await sessionService.switchEquipment('dani', { ...turn, from, to });
    const parts = async () => (await read()).filter((i) => i.original_ex_id === orig.original_ex_id);
    expect(await parts()).toMatchObject([
      { ex_id: from, done: [{ kg: 20 }], prediction: { sets: 1 } },
      { ex_id: to, done: [], prediction: { sets: orig.prediction.sets - 1, kg: 77 } },
    ]);
    await sessionService.saveSet('dani', { ...turn, set: { ...set, ex_id: to, kg: 77, id: 'b' } });
    await sessionService.saveSet('dani', { ...turn, set: { ...set, revision: 1, kg: 22 } });
    expect(await parts()).toMatchObject([
      { ex_id: from, done: [{ kg: 22 }] },
      { ex_id: to, done: [{ kg: 77 }], prediction: { kg: 77 } },
    ]);
    await expect(
      sessionService.saveSet('dani', { ...turn, set: { ...set, id: 'x', set_idx: 2 } }),
    ).rejects.toMatchObject({ code: 'bad_slot' });
    const before = structuredClone(storedLogs);
    await sessionService.undo('dani', { ...turn, id: 'a', revision: 2 });
    expect(await parts()).toMatchObject([{ ex_id: to, prediction: { sets: orig.prediction.sets } }]);
    storedLogs = before;
    await sessionService.close('dani', turn);
    expect(savedState.e1rm_map[from]).toMatchObject({ last_complete: false, last_kg: 22 });
    expect(savedState.e1rm_map[to]).toMatchObject({ last_complete: false, last_kg: 77 });
    await expect(sessionService.switchEquipment('dani', { ...turn, from, to })).rejects.toMatchObject({
      code: 'locked',
    });
  });
  it('aplica la racha solo al ejercicio con evidencia y congela su objetivo al iniciar', async () => {
    vi.setSystemTime(new Date('2026-12-21T15:00Z'));
    const shift = { date: '2026-12-21', day_key: 'lun_am' };
    const item = (await sessionService.getToday('dani')).items.find(
      (i) => i.plan.technique === 'normal' && i.plan.rep_max - i.plan.rep_min >= 2 && i.plan.sets >= 2,
    )!;
    expect(item).toBeDefined();
    const reps = item.plan.rep_min;
    savedState.recentTraining = [14, 15, 17, 19].map((day) => ({
      date: '2026-12-' + day,
      key: 'am',
      good: true,
      easy: day === 14 ? [item.ex_id] : [],
    }));
    savedState.e1rm_map[item.ex_id] = {
      updated: '2026-12-14',
      last_kg: 30,
      last_reps: Array(item.plan.sets).fill(reps),
      last_tech: 4,
      last_pain: 0,
      last_complete: true,
      last_rir: 3,
      effort_reported: true,
      samples: [],
      ewma: 42,
      e1rm: 42,
      sd: 0,
      slope: 0,
      drops_in_row: 0,
    };
    const read = async () =>
      (await sessionService.getToday('dani')).items.find((i) => i.ex_id === item.ex_id)!.prediction;
    expect((await read()).reps).toBe(reps + 1);
    await sessionService.saveCheckIn('dani', { ...shift, checkin: { sleep_h: 8, pain: 0, energy: 5 } });
    expect((await read()).reps).toBe(reps + 2);
    await sessionService.saveSet('dani', {
      ...shift,
      set: {
        ex_id: item.ex_id,
        id: 'extra',
        kg: 30,
        reps: reps + 2,
        set_idx: 1,
        pain: 0,
        tech: 4,
        rir: 2,
        done_at: new Date().toISOString(),
      },
    });
    savedState.recentTraining = [];
    expect((await read()).reps).toBe(reps + 2);
    await sessionService.close('dani', shift);
    expect(savedState.recentTraining).toMatchObject([{ date: shift.date, good: false }]);
  });
  const scope = { date: '2026-12-14', day_key: 'lun_am', run_id: vacPlan.id };
  async function measured(kg = 30, date = scope.date) {
    const ex_id = (await sessionService.getToday('dani', { date, dayKey: scope.day_key })).items[0]!.ex_id;
    const set = {
      ex_id,
      id: 'measurement-' + date,
      kg,
      reps: 9,
      set_idx: 1,
      tech: null,
      pain: null,
      rir: 2,
      done_at: date + 'T13:00:00Z',
      source: 'watch' as const,
      effort_reported: false,
    };
    await sessionService.saveSet('dani', { ...scope, date, set });
    return set;
  }

  it('un evento antiguo tras un fallo de cierre no borra los 50 kg de la semana posterior', async () => {
    const early = await measured();
    const log = storedLogs[0]!;
    log.closed_at = early.done_at;
    log.log_obj.pending_close = true;
    log.log_obj.prior = { memory: {}, flag: false, until: null };
    log.log_obj.receipt = 'interrupted';
    const later = '2026-12-21';
    vi.setSystemTime(new Date(later + 'T15:00:00Z'));
    const subsequent = await measured(50, later);
    expect(subsequent.ex_id).toEqual(early.ex_id);
    await sessionService.close('dani', { ...scope, date: later });
    const before = structuredClone(savedState);
    await sessionService.saveSet('dani', { ...scope, set: early });
    expect(savedState.e1rm_map[early.ex_id]?.last_kg).toBe(50);
    expect(savedState).toEqual(before);
    expect(storedLogs).toHaveLength(2);
    expect(storedLogs.find((x) => x.session_date === scope.date)?.log_obj).toMatchObject({
      history_only: true,
      pending_close: false,
    });
  });

  it('reintentar una sesión ya aplicada solo retira la marca pendiente', async () => {
    await measured();
    await sessionService.close('dani', scope);
    storedLogs[0]!.log_obj.pending_close = true;
    const before = structuredClone(savedState);
    await sessionService.close('dani', scope);
    expect(savedState).toEqual(before);
    expect(storedLogs[0]!.log_obj.pending_close).toBe(false);
  });

  it('si la RPC falla el turno se conserva abierto y reintentar aplica una sola muestra', async () => {
    const { userRepo } = await import('@/services/userRepo');
    const set = await measured();
    const before = structuredClone(storedLogs);
    vi.mocked(userRepo.commitClose).mockRejectedValueOnce(new Error('rollback'));
    await expect(sessionService.close('dani', scope)).rejects.toThrow('rollback');
    expect(storedLogs).toEqual(before);
    expect(savedState.e1rm_map).toEqual({});
    await sessionService.close('dani', scope);
    await sessionService.close('dani', scope);
    expect(savedState.e1rm_map[set.ex_id]?.samples).toHaveLength(1);
  });

  it('una sugerencia no confirmada no agrega muestras ni activa récords', async () => {
    await measured();
    storedLogs[0]!.log_obj.sets[0]!.confirmed = false;
    await sessionService.close('dani', scope);
    expect(savedState.e1rm_map).toEqual({});
    expect(storedLogs[0]!.log_obj.records).toEqual([]);
  });

  it('el registro retroactivo sugerido conserva procedencia y no crea fuerza', async () => {
    await sessionService.completeRetroactive('dani', scope);
    expect(savedState.e1rm_map).toEqual({});
    expect(storedLogs[0]!.log_obj.sets[0]).toMatchObject({
      confirmed: false,
      tech: null,
      pain: null,
      confidence_level: 'estimated',
    });
  });

  it('la auditoría encuentra un ejercicio más allá del registro 250 sin escribir memoria', async () => {
    const set = await measured();
    await sessionService.close('dani', scope);
    const old = storedLogs[0]!;
    storedLogs.unshift(
      ...Array.from({ length: 250 }, (_, i) => ({
        ...old,
        id: 'other-' + i,
        log_obj: { ...old.log_obj, sets: [] },
      })),
    );
    const before = structuredClone(savedState);
    const route = await import('@/app/api/progress/route');
    const result = await route.GET(
      new Request('https://example.org/api/progress?audit_exercise=' + set.ex_id),
    );
    expect((await result.json()).data).toMatchObject({
      preview: true,
      truncated: false,
      candidate: { last_kg: 30 },
    });
    expect(savedState).toEqual(before);
  });

  afterEach(() => {
    vi.useRealTimers();
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00Z'));
    storedLogs = [];
    savedState = { ...mockUser.state_obj, e1rm_map: {}, deload_flag: false, deload_until: null };
  });

  it('arma sesión doble del lunes sin esperar al clima y cierre idempotente actualizando e1RM', async () => {
    // 2026-12-14 es lunes: debe traer lun_am y lun_pm
    const session = await sessionService.getToday('dani', { date: '2026-12-14', dayKey: 'lun_am' });
    expect(session.week).toBe(1);
    expect(session.sibling_days).toEqual(['lun_am', 'lun_pm']);
    expect(session.extras).toEqual({});
    expect(session.items.length).toBeGreaterThan(0);

    const firstEx = session.items[0]!;
    await sessionService.saveSet('dani', {
      date: '2026-12-14',
      day_key: 'lun_am',
      set: {
        id: 'set-1',
        ex_id: firstEx.ex_id,
        set_idx: 1,
        kg: 22.5,
        reps: 10,
        rir: 2,
        pain: 0,
        tech: 4,
        done_at: '2026-12-14T10:00:00Z',
      },
    });

    const closed1 = await sessionService.close('dani', { date: '2026-12-14', day_key: 'lun_am' });
    expect(['fire', 'solid', 'tired']).toContain(closed1.status);
    expect(savedState.e1rm_map[firstEx.ex_id]?.samples).toHaveLength(1);

    const pm = await sessionService.getToday('dani', { date: '2026-12-14', dayKey: 'lun_pm' });
    expect(pm.editable).toBe(true);
    expect(pm.closed).toBe(false);
    const previous = structuredClone(savedState);
    // Re-cerrar el mismo día (edición dentro de 24h) no debe duplicar muestras EWMA
    await sessionService.close('dani', { date: '2026-12-14', day_key: 'lun_am' });
    expect(savedState.e1rm_map[firstEx.ex_id]?.samples).toHaveLength(1);
    expect(savedState).toEqual(previous);
    const set = storedLogs[0]!.log_obj.sets[0]!;
    await sessionService.saveSet('dani', { date: '2026-12-14', day_key: 'lun_am', set: { ...set, kg: 30 } });
    expect(savedState.e1rm_map[firstEx.ex_id]?.samples).toHaveLength(1);
    expect(savedState.e1rm_map[firstEx.ex_id]?.ewma).toBe(42);
  });

  it('resuelve omisiones del cliente al guardar y corregir, respetando el cero intencional', async () => {
    const shift = { date: '2026-12-14', day_key: 'lun_am' };
    const item = (await sessionService.getToday('dani')).items[0]!;
    const set = {
      id: 'omitted',
      ex_id: item.ex_id,
      set_idx: 1,
      kg: 30,
      reps: 8,
      rir: 0,
      effort_reported: false,
      pain: 0 as const,
      tech: 4 as const,
      done_at: '2026-12-14T12:00:00Z',
    };
    await sessionService.saveSet('dani', { ...shift, set });
    expect(storedLogs[0]?.log_obj.sets[0]?.rir).toBe(item.prediction.rir);
    await sessionService.close('dani', shift);
    expect(savedState.e1rm_map[item.ex_id]?.last_rir).toBe(item.prediction.rir);
    await sessionService.saveSet('dani', { ...shift, set: { ...set, revision: 1, effort_reported: true } });
    expect(savedState.e1rm_map[item.ex_id]?.last_rir).toBe(0);
  });

  it('permite corregir y deshacer sin sumar series', async () => {
    const shift = { date: '2026-12-14', day_key: 'lun_am', run_id: vacPlan.id };
    const set = {
      id: 'a',
      ex_id: 'ext_triceps_overhead',
      set_idx: 1,
      kg: 25,
      reps: 9,
      rir: 1,
      pain: 0 as const,
      tech: 4 as const,
      done_at: '2026-12-14T12:00:00Z',
    };
    await sessionService.saveSet('dani', { ...shift, set });
    await sessionService.saveSet('dani', { ...shift, set: { ...set, revision: 1, kg: 20 } });
    expect(storedLogs[0]?.log_obj.sets.map((s) => s.kg)).toEqual([20]);
    await sessionService.undo('dani', { ...shift, id: 'a', revision: 2 });
    expect(storedLogs[0]?.log_obj.sets).toEqual([]);
    expect(storedLogs[0]?.log_obj.deleted_ids).toContain('a');
    await expect(sessionService.saveSet('dani', { ...shift, set })).rejects.toMatchObject({ status: 409 });
    await expect(sessionService.close('dani', shift)).rejects.toMatchObject({ code: 'no_sets' });
  });

  it('calcula progreso semanal, racha de 84 días y nutrición', async () => {
    const progress = await progressService.get('dani');
    expect(progress.streak).toHaveLength(84);
    expect(progress.volume.length).toBeGreaterThan(10);
    expect(progress.nutrition.weekly_avg).toHaveLength(1);
    expect(progress.nutrition.kcal_adjust).toBe(0);
    vi.setSystemTime(new Date('2026-12-28T15:00Z'));
    const later = await progressService.get('dani');
    expect(later.nutrition.weekly_avg).toHaveLength(3);
    expect(later.nutrition.rate_kg_week).toBeNull();
  });

  it('apiClient nunca lanza excepciones ante fallo de red', async () => {
    const res = await api<unknown>('http://127.0.0.1:1/unreachable');
    expect(res.ok).toBe(false);
  });
});

describe('memoria por sesión', () => {
  const date = '2026-12-14',
    shift = { date, day_key: 'lun_am' },
    ex_id = 'ext_triceps_overhead';
  const set = {
    id: 'a',
    ex_id,
    set_idx: 1,
    kg: 25,
    reps: 10,
    rir: 2,
    pain: 0 as const,
    tech: 4 as const,
    done_at: date + 'T15:00:00Z',
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T15:00Z'));
    storedLogs = [];
    savedState = structuredClone(mockUser.state_obj);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('una meta congelada evita catálogo y ajustes, sin permitir saltos de serie',async()=>{
    const { userRepo } = await import('@/services/userRepo');
    await sessionService.saveSet('dani',{...shift,set});
    vi.mocked(userRepo.getExercises).mockClear();
    vi.mocked(userRepo.getPlanOverrides).mockClear();
    await expect(sessionService.saveSet('dani',{...shift,set:{...set,id:'c',set_idx:3}})).rejects.toMatchObject({status:409});
    await sessionService.saveSet('dani',{...shift,set:{...set,id:'b',set_idx:2}});
    expect(userRepo.getExercises).not.toHaveBeenCalled();
    expect(userRepo.getPlanOverrides).not.toHaveBeenCalled();
    expect(storedLogs[0]!.log_obj.sets).toHaveLength(2);
  });
  it('aprende de las series válidas sin premiar la incompleta y conserva el dolor',async()=>{
    await sessionService.saveSet('dani',{...shift,set});
    storedLogs[0]!.log_obj.sets.push({...set,id:'b',set_idx:2,kg:0,pain:3,confirmed:true});
    await sessionService.close('dani',shift);
    const memory=savedState.e1rm_map[ex_id]!;
    expect(memory.samples).toHaveLength(1);
    expect(memory).toMatchObject({last_kg:25,last_complete:false,last_pain:3,pain_guard:2});
    expect(storedLogs[0]!.log_obj.records).toEqual([]);
  });
  it('un registro sin medición suma asistencia pero no aprende sus propias sugerencias', async () => {
    await sessionService.completeRetroactive('dani', shift);
    expect(savedState.e1rm_map).toEqual({});
    expect(storedLogs[0]?.closed_at).toBeTruthy();
  });
  it('un segundo turno no elimina otras muestras del mismo día y corregir no duplica', async () => {
    const { BaselineEngine } = await import('@/engines');
    const m = new BaselineEngine(mockUser).fromTest(20, 10, 1, date);
    savedState.e1rm_map[ex_id] = m;
    await sessionService.saveSet('dani', { ...shift, set });
    await sessionService.close('dani', shift);
    await sessionService.saveSet('dani', { ...shift, set: { ...set, revision: 1, kg: 30 } });
    expect(savedState.e1rm_map[ex_id]?.samples).toHaveLength(2);
  });
  it('no prolonga la descarga por levantar menos durante la misma', async () => {
    const { BaselineEngine } = await import('@/engines');
    const mem = new BaselineEngine(mockUser).fromTest(45, 12, 1, date);
    savedState.e1rm_map[ex_id] = { ...mem, drops_in_row: 1 };
    savedState.deload_flag = true;
    savedState.deload_until = '2026-12-16';
    await sessionService.saveSet('dani', { ...shift, set });
    await sessionService.close('dani', shift);
    expect(savedState.deload_until).toBe('2026-12-16');
    expect(savedState.e1rm_map[ex_id]?.ewma).toBe(mem.ewma);
  });
});

it('avisa solo si coinciden pérdida rápida y descenso repetido reciente del plan activo', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-04T16:00:00Z'));
  try {
    const date = '2027-01-04',
      id = 'press_inclinado_30';
    const { BaselineEngine } = await import('@/engines');
    const m = new BaselineEngine(mockUser).fromTest(30, 10, 1, date);
    m.samples = ['2026-12-14', '2026-12-21', '2026-12-28', date].map((date, i) => ({ date, e1rm: 60 - i * 4 }));
    savedState = {
      ...mockUser.state_obj,
      active_goal: 'cut',
      body_weights: m.samples.map(({ date }, i) => ({ date, kg: 82 - i * 2 })),
      e1rm_map: { [id]: m },
    };
    storedLogs = m.samples.map(({ date }, i) => ({
      id: String(i),
      user_id: 'dani',
      day_key: 'lun_am',
      plan_id: vacPlan.id,
      session_date: date,
      week_num: Math.min(i + 1,3),
      closed_at: date,
      status: 'solid',
      log_obj: {
        sets: [{ id: 's', ex_id: id, set_idx: 1, kg: 40, reps: 10, rir: 2, pain: 0, tech: 4, done_at: date }],
        checkin: { sleep_h: 7, energy: 3, pain: 0 },
        swaps: {},
      },
    }));
    expect((await progressService.get('dani')).nutrition.performanceAlert).toContain('rendimiento');
    storedLogs[1]!.log_obj.deload = true;
    expect((await progressService.get('dani')).nutrition.performanceAlert).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('https://local.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) },
  });
  return { getSupabase: () => client };
});
import { GET as next } from '@/app/api/watch/next/route';
import { POST as sync } from '@/app/api/watch/sync/route';
import { POST as pulse } from '@/app/api/watch/hr-batch/route';
import { digest } from '@/lib/watchAuth';

describe('V2 Atajos con sesión real del plan', () => {
  const token = 'gym_' + 'a'.repeat(43);
  const events = new Map<string, { receipt: unknown }>();
  let revoked = false;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00Z'));
    storedLogs = [];
    savedState = { ...mockUser.state_obj, e1rm_map: {}, run_id: 'ciclo-1' };
    events.clear();
    revoked = false;
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const url = new URL(input),
        q = url.searchParams;
      const data = init.body ? JSON.parse(String(init.body)) : null;
      const one = (row: unknown) =>
        Response.json(
          new Headers(init.headers).get('accept')?.includes('vnd.pgrst.object') ? row : row ? [row] : [],
        );
      if (url.pathname.endsWith('/user_watch_tokens')) {
        if (q.get('revoked_at') !== 'is.null' || q.get('token_hash') !== 'eq.' + digest(token) || revoked)
          return one(null);
        return one({ id: 'w1', user_id: 'dani' });
      }
      if (!url.pathname.endsWith('/watch_events')) throw Error('tabla inesperada');
      if (init.method === 'POST') {
        if (data.user_id !== 'dani') throw Error('cuenta equivocada');
        events.set(data.event_id, data);
      } else {
        if (q.get('user_id') !== 'eq.dani') throw Error('cuenta equivocada');
        const key = q.get('event_id')!.slice(3);
        if (init.method === 'PATCH') Object.assign(events.get(key)!, data);
        else return one(events.get(key));
      }
      return new Response(null, { status: 204 });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const req = (body?: unknown) =>
    new Request('https://example.org/api/watch', {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
  const read = async () => (await next(req())).json();
  const input = (c: Record<string, unknown>, action: string) => ({
    sessionId: c.sessionId,
    exerciseId: c.exerciseId,
    setIndex: c.setIndex,
    revision: c.revision,
    action,
    eventId: action + '-' + c.revision,
  });
  const send = async (body: unknown) => (await sync(req(body))).json();
  const start = async () => send(input(await read(), 'start'));
  it('mantiene el turno de Bogotá al cruzar medianoche y respeta la hora de la serie', async () => {
    vi.setSystemTime(new Date('2026-12-15T04:50Z'));
    const first = await start();
    vi.setSystemTime(new Date('2026-12-15T05:10Z'));
    expect((await read()).sessionId).toBe(first.sessionId);
    const body = input(first, 'confirm');
    const saved = await send({...body, completedAt:'2026-12-15T00:09:50-05:00'});
    expect(saved.status).toBe('ok');
    expect(storedLogs[0]?.session_date).toBe('2026-12-14');
    expect(storedLogs[0]?.log_obj.sets[0]?.done_at).toBe('2026-12-15T05:09:50.000Z');
    expect(await send(body)).toEqual(saved);
    expect(await send(input(saved,'finish'))).toMatchObject({finished:true});
  });
  it('usa la hora del servidor si el reloj está atrasado más de cinco minutos', async () => {
    await send({...input(await read(),'confirm'), completedAt:'2026-12-14T14:54:59Z'});
    expect(storedLogs[0]?.log_obj.sets[0]?.done_at).toBe(new Date().toISOString());
  });
  it('V2.1 inicia al confirmar la primera serie y no duplica el inicio ni la serie', async () => {
    const first = await read();
    const body = { ...input(first, 'confirm'), autoFinish: true };
    expect(first).toMatchObject({ needsStart: true, isLastSet: false });
    const result = await send(body);
    expect(result).toMatchObject({ status: 'ok', needsStart: false, finished: false, autoFinished: false });
    expect(await send(body)).toEqual(result);
    expect(storedLogs[0]?.log_obj).toMatchObject({ watch_started: true, sync_rev: 1 });
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(1);
    expect((await read()).revision).toBe(result.revision);
    expect(events.size).toBe(1);
  });

  it('V2.1 marca solo la última serie del turno en next y sync, incluso al ajustar', async () => {
    const session = await sessionService.getToday('dani');
    const total = session.items.reduce((sum, i) => sum + i.prediction.sets, 0);
    let c = await read();
    for (let i = 0; i < total; i++) {
      expect(c.isLastSet).toBe(i === total - 1);
      expect((await read()).isLastSet).toBe(c.isLastSet);
      c = await send({ ...input(c, 'adjust'), reps: c.reps, autoFinish: true, forceConfirm: true });
      expect(c.finished).toBe(i === total - 1);
    }
    expect(c).toMatchObject({ autoFinished: true, isLastSet: false, setIndex: 0 });
  });

  it('V2.1 cierra con la última confirmación y aprende una vez aunque se corte el guardado', async () => {
    const { userRepo } = await import('@/services/userRepo');
    // El lunes tiene dos turnos. El segundo simula un fallo después de guardar la serie.
    for (const interrupted of [false, true]) {
      let c = await read();
      const session = await sessionService.getToday('dani', { watch: true });
      const n = session.items.reduce((sum, i) => sum + i.prediction.sets, 0);
      for (let i = 1; i < n; i++) c = await send(input(c, 'confirm'));
      const body = { ...input(c, 'confirm'), autoFinish: true };
      const before = structuredClone(savedState);
      if (interrupted) {
        vi.mocked(userRepo.commitClose).mockRejectedValueOnce(new Error('corte'));
        expect((await sync(req(body))).status).toBe(500);
        expect(savedState).toEqual(before);
        expect(storedLogs[0]?.log_obj.sets).toHaveLength(n);
      }
      const result = await send(body);
      expect(result).toMatchObject({
        status: 'ok', finished: true, autoFinished: true, setIndex: 0, restSeconds: 0,
        summaryText: n + '/' + n + ' series · Sesión guardada',
      });
      expect(storedLogs[0]?.closed_at).toBeTruthy();
      expect(storedLogs[0]?.log_obj.sets).toHaveLength(n);
      expect(savedState.e1rm_map).not.toEqual(before.e1rm_map);
      const learned = structuredClone(savedState);
      expect(await send(body)).toEqual(result);
      expect(savedState).toEqual(learned);
    }
  });

  it('rechaza un token revocado o una cookie sin token antes de tocar la sesión', async () => {
    revoked = true;
    for (const route of [next, sync, pulse]) expect((await route(req())).status).toBe(401);
    expect((await next(new Request('https://example.org'))).status).toBe(401);
    expect(events.size).toBe(0);
  });
  it('entrega tarjetas planas de menos de 1 KB con inicio único y turno exacto', async () => {
    const first = await read();
    expect(first).toMatchObject({ needsStart: true, setIndex: 1, finished: false });
    expect(Buffer.byteLength(JSON.stringify(first))).toBeLessThan(1024);
    const started = await start();
    expect(started).toMatchObject({ status: 'ok', needsStart: false });
    expect((await read()).revision).toBe(started.revision);
    expect((await sync(req({ ...input(started, 'confirm'), setIndex: 2 }))).status).toBe(409);
  });
  it('rechaza otra sesión, revisión anterior, suplantación de cuenta y números inválidos', async () => {
    const c = await start(),
      body = input(c, 'confirm');
    for (const overrides of [
      { sessionId: '2026-12-14.' + 'f'.repeat(32) },
      { revision: '0'.repeat(24) },
      { exerciseId: 'otro' },
    ])
      expect((await sync(req({ ...body, ...overrides }))).status).toBe(409);
    for (const overrides of [
      { user_id: 'otra' },
      { weight: null },
      { weight: '' },
      { reps: '8,2' },
      { forceConfirm: 'true' },
    ])
      expect((await sync(req({ ...body, ...overrides }))).status).toBe(400);
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(0);
  });
  it('recorre el turno solo con las respuestas de sync y entrega la tarjeta para finalizar', async () => {
    let c = await start();
    const n = (await sessionService.getToday('dani')).items.reduce((sum, i) => sum + i.prediction.sets, 0);
    for (let i = 0; i < n; i++) {
      c = await send(input(c, 'confirm'));
      expect(c.status).toBe('ok');
      expect(Buffer.byteLength(JSON.stringify(c))).toBeLessThan(1024);
    }
    expect(c).toMatchObject({ setIndex: 0, exerciseId: '', finished: false, restSeconds: 0 });
    expect(await send(input(c, 'finish'))).toMatchObject({ finished: true, status: 'ok' });
  });
  it('ajusta coma decimal y confirma un reintento una sola vez', async () => {
    const action = { ...input(await start(), 'adjust'), weight: '82,5', reps: '10', forceConfirm: true };
    const result = await send(action);
    expect(result.status).toBe('ok');
    expect(await send({ ...action, weight: 82.5 })).toEqual(result);
    expect((await read()).revision).toBe(result.revision);
    expect(storedLogs[0]?.log_obj.sets).toMatchObject([
      { kg: 82.5, reps: 10, pain: null, tech: null, confirmed: true },
    ]);
    expect((await sync(req({ ...action, reps: 11 }))).status).toBe(409);
  });
  it('pide confirmación antes de guardar un valor atípico', async () => {
    const body = { ...input(await start(), 'adjust'), weight: '800' };
    expect(await send(body)).toMatchObject({ status: 'needs_confirmation' });
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(0);
    expect((await send({ ...body, forceConfirm: true })).status).toBe('ok');
  });
  it('recupera el recibo tras un corte y deshace sin duplicar', async () => {
    const body = input(await start(), 'confirm');
    const c = await send(body);
    events.get(body.eventId)!.receipt = { pending: true, restSeconds: c.restSeconds };
    expect((await send(body)).revision).toBe(c.revision);
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(1);
    expect(await send(input(c, 'undo'))).toMatchObject({ status: 'ok', setIndex: 1, needsStart: false });
    expect(storedLogs[0]?.log_obj.sets).toHaveLength(0);
  });
  it('cierra una vez, permite el segundo turno y conserva la memoria al recibir pulso', async () => {
    const c = await send(input(await start(), 'confirm'));
    const finish = input(c, 'finish');
    expect(await send(finish)).toMatchObject({ finished: true, status: 'ok' });
    const before = structuredClone(savedState);
    expect((await read()).sessionId).not.toBe(c.sessionId);
    expect((await send(finish)).finished).toBe(true);
    const samples = [0, 30, 60, 90].flatMap((t, i) =>
      [-2, -1, 0].map((d) => ({
        ts: new Date(Date.now() + (t + d) * 1000).toISOString(),
        bpm: 150 - i * 10,
      })),
    );
    vi.setSystemTime(new Date('2026-12-14T15:02Z'));
    const body = {
      sessionId: c.sessionId,
      timestampsText: samples.map((p) => p.ts).join('\r\n'),
      bpmText: samples.map((p) => p.bpm).join('\n'),
    };
    expect(await (await pulse(req(body))).json()).toEqual({ status: 'ok', matched: 1, updated: 1 });
    expect(storedLogs[0]?.log_obj.sets[0]?.recovery).toEqual({ end: 150, s30: 140, s60: 130, s90: 120 });
    expect(await (await pulse(req({ samples }))).json()).toMatchObject({ matched: 1, updated: 0 });
    expect(savedState).toEqual(before);
  });
  it('rechaza listas desiguales y evita mover una línea vacía', async () => {
    for (const bpmText of ['150', '150\n\n145'])
      expect(
        (await pulse(req({ timestampsText: '2026-12-14T14:00:00Z\n2026-12-14T14:00:01Z', bpmText }))).status,
      ).toBe(400);
  });
  it('asocia pulso en español solo al turno más reciente en las últimas seis horas', async () => {
    await send(input(await start(), 'confirm'));
    const current = storedLogs[0]!;
    const older = structuredClone(current);
    older.day_key = 'otro';
    older.id = 'otro';
    older.log_obj.sets[0]!.done_at = '2026-12-14T14:59:59Z';
    storedLogs.push(older);
    vi.setSystemTime(new Date('2026-12-14T15:02:00Z'));
    const batch = {
      timestampsText: ['09:59:57', '09:59:58', '', '09:59:59', '10:00:00', '10:00:28', '10:00:29', '10:00:30']
        .map((t) => (t ? '2026-12-14T' + t + '-05:00' : ''))
        .join('\r\n'),
      bpmText: '142,5 lpm\n142,5\n\n142,5 LPM\nerror\n120 bpm\n120,0\n120 lpm',
    };
    expect(await (await pulse(req(batch))).json()).toEqual({ status: 'ok', matched: 1, updated: 1 });
    expect(storedLogs.find((l) => l.id === current.id)?.log_obj.sets[0]?.recovery).toMatchObject({
      end: 143,
      s30: 120,
    });
    expect(older.log_obj.sets[0]?.recovery).toBeUndefined();
    expect(await (await pulse(req({ ...batch, sessionId: '' }))).json()).toMatchObject({
      matched: 1,
      updated: 0,
    });
    vi.setSystemTime(new Date('2026-12-14T21:00:01Z'));
    expect(await (await pulse(req(batch))).json()).toEqual({ status: 'ok', matched: 0, updated: 0 });
  });
  it('acepta controles sin posición, cambia la revisión al deshacer y vuelve a aceptar el mismo recibo', async () => {
    const control = (c: Record<string, unknown>, action: string) => ({
      action,
      sessionId: c.sessionId,
      revision: c.revision,
      eventId: action + '-' + c.revision,
    });
    const open = await send(control(await read(), 'start'));
    expect(open).toMatchObject({ needsStart: false, status: 'ok' });
    expect((await sync(req(control(open, 'confirm')))).status).toBe(400);
    const saved = await send(input(open, 'confirm'));
    const undo = { ...control(saved, 'undo'), completedAt: '2026-12-14T10:00:00-05:00' };
    const restored = await send(undo);
    expect(restored).toMatchObject({ status: 'ok', setIndex: 1 });
    expect(restored.revision).not.toBe(saved.revision);
    expect(restored.revision).not.toBe(open.revision);
    expect((await read()).revision).toBe(restored.revision);
    expect(await send(undo)).toEqual(restored);
    const second = await send(input(restored, 'confirm'));
    expect(await send(control(second, 'finish'))).toMatchObject({ finished: true, status: 'ok' });
  });
  it('devuelve 200 y un mensaje corto tanto en descanso como tras el último turno', async () => {
    savedState.day_moves = { '2026-12-14': '2026-12-15' };
    const rest = await next(req());
    expect(rest.status).toBe(200);
    expect(await rest.json()).toMatchObject({ finished: true, message: 'Hoy es día de descanso' });
    savedState.day_moves = {};
    for (let turn = 0; turn < 2; turn++) {
      const c = await send(input(await start(), 'confirm'));
      expect(await send(input(c, 'finish'))).toMatchObject({ finished: true });
    }
    const complete = await next(req());
    expect(complete.status).toBe(200);
    expect(await complete.json()).toMatchObject({ finished: true, message: 'Entrenamiento completado' });
  });
  it('resume la última serie y distingue el cierre confirmado de un turno parcial', async () => {
    let c = await start();
    const n = (await sessionService.getToday('dani')).items.reduce((sum, i) => sum + i.prediction.sets, 0);
    for (let i = 0; i < n; i++) c = await send(input(c, 'confirm'));
    expect(c.summaryText).toBe(n + '/' + n + ' series · Listo para cerrar');
    const result = await send(input(c, 'finish'));
    expect(result.summaryText).toBe(n + '/' + n + ' series · Sesión guardada');
    expect(result.summaryText.length).toBeLessThan(60);
    const partial = await send(input(await start(), 'confirm'));
    const closed = await send(input(partial, 'finish'));
    expect(closed.summaryText).toMatch(/^1\/\d+ series · Sesión guardada$/);
  });
});
