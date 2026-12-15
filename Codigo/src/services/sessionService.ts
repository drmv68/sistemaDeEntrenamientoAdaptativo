import 'server-only';
import { BODY_WEIGHTS_MAX, CHECKIN_DEFAULTS, DROP_TOLERANCE, EDIT_WINDOW_H } from '@/config/constants';
import type { MuscleId } from '@/config/muscles';
import {
  AdaptiveEngine,
  BaselineEngine,
  PlainLanguageAdapter,
  ReadinessEngine,
  addDays,
  epley,
} from '@/engines';
import { optionalAfternoon } from '@/engines/recovery';
import { prescribedEffort } from '@/engines/progression';
import { weeklySummary } from '@/engines/summary';
import { isStrength } from '@/engines/units';
import type { ReadinessPerfSample } from '@/engines/ReadinessEngine';
import { dayKeysFor, dayLabelFor, todayBogota, weekOf } from '@/lib/calendar';
import { belongs, catalog } from '@/lib/cycle';
import { AppError } from '@/lib/http';
import { planService } from '@/services/planService';
import { userRepo } from '@/services/userRepo';
import type {
  CheckIn,
  Exercise,
  ExerciseMemory,
  Plan,
  Readiness,
  SessionDTO,
  SessionItemDTO,
  SessionLog,
  SetLog,
  UserPublic,
} from '@/types/contracts';

function primaryMuscle(ex: Exercise): MuscleId {
  const entries = Object.entries(ex.meta_obj.muscles) as [MuscleId, 1 | 0.5 | undefined][];
  const main = entries.find(([, w]) => w === 1) ?? entries[0];
  return main?.[0] ?? 'core';
}

function isLogEditable(log: SessionLog | undefined): boolean {
  if (!log?.closed_at) return true;
  return Date.now() - Date.parse(log.closed_at) < EDIT_WINDOW_H * 3600 * 1000;
}

function upsertBodyWeight(
  list: readonly { date: string; kg: number }[],
  date: string,
  kg: number,
): { date: string; kg: number }[] {
  const next = list.filter((entry) => entry.date !== date);
  next.push({ date, kg });
  next.sort((a, b) => a.date.localeCompare(b.date));
  return next.slice(-BODY_WEIGHTS_MAX);
}

function emptySession(date: string, finished: boolean): SessionDTO {
  return {
    date,
    week: 1,
    weeks_total: 1,
    day_key: 'descanso',
    day_label: 'Día libre',
    sibling_days: [],
    is_deload: false,
    status: null,
    editable: true,
    items: [],
    extras: {},
    plan_finished: finished,
  };
}

async function loadActiveContext(
  userId: string,
  date: string,
  preferredDayKey?: string,
): Promise<{
  user: UserPublic;
  plan: Plan;
  week: number;
  siblingDays: string[];
  dayKey: string;
}> {
  const user = await userRepo.getPublic(userId);
  if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

  const { active_plan_id, plan_start_date, day_moves } = user.state_obj;
  if (!active_plan_id || !plan_start_date) {
    throw new AppError('no_plan', 'Elige un plan antes de iniciar tu sesión.', 400);
  }

  const plan = await planService.getPlan(active_plan_id);
  if (!plan) throw new AppError('plan_not_found', 'Tu plan activo no existe en el banco.', 404);

  const rawWeek = weekOf(plan_start_date, date);
  if (rawWeek > plan.weeks_total) {
    throw new AppError('plan_finished', 'Ya completaste todas las semanas de este plan.', 400);
  }

  const siblingDays = dayKeysFor(plan, date, day_moves);
  if (siblingDays.length === 0) {
    throw new AppError('rest_day', 'Hoy toca descanso según tu calendario.', 400);
  }

  if (preferredDayKey && !siblingDays.includes(preferredDayKey)) {
    throw new AppError('invalid_day', 'El turno no corresponde a esta fecha.');
  }
  if (date < plan_start_date || date > todayBogota())
    throw new AppError('invalid_date', 'Fecha fuera del plan.');
  const dayKey = preferredDayKey && siblingDays.includes(preferredDayKey) ? preferredDayKey : siblingDays[0]!;

  return { user, plan, week: rawWeek, siblingDays, dayKey };
}

function buildSessionItems(
  user: UserPublic,
  plan: Plan,
  week: number,
  dayKey: string,
  date: string,
  isDeload: boolean,
  log: SessionLog | undefined,
  exercises: Map<string, Exercise>,
): SessionItemDTO[] {
  exercises = catalog(plan, exercises);
  const planItems = [...(plan.plan_obj.weeks[String(week)]?.[dayKey] ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  if (planItems.length === 0) return [];

  const baseline = new BaselineEngine({
    sex: user.sex,
    weight_kg: user.weight_kg,
    level: user.level,
  });
  const adaptive = new AdaptiveEngine({ today: date, level: user.level });

  try {
    const out: SessionItemDTO[] = [];
    for (const item of planItems) {
      const swappedId =
        log?.log_obj.swaps[item.ex_id] ??
        (user.state_obj.temporary?.date === date ? user.state_obj.temporary.swaps[item.ex_id] : undefined) ??
        user.state_obj.custom_swaps[item.ex_id] ??
        item.ex_id;
      const ex = exercises.get(swappedId) ?? exercises.get(item.ex_id);
      if (!ex) continue;

      const mem = user.state_obj.e1rm_map[ex.id];
      const stepKg = user.state_obj.step_overrides[ex.id] ?? ex.step_kg;
      const baseRes = baseline.compute({
        exercise: ex,
        memory: mem,
        target: { reps: item.rep_min, rir: item.rir },
        stepOverride: stepKg,
      });
      const prediction = adaptive.predict(item, mem, baseRes.kg, {
        scheduled: plan.plan_obj.deload_weeks.includes(week),
        is_deload: isDeload,
        step_kg: stepKg,
        substitutes: ex.meta_obj.substitutes,
      });

      const done = (log?.log_obj.sets ?? [])
        .filter((s) => s.ex_id === ex.id)
        .sort((a, b) => a.set_idx - b.set_idx);

      out.push({
        ex_id: ex.id,
        original_ex_id: item.ex_id,
        name: ex.name,
        is_compound: ex.is_compound,
        chip: primaryMuscle(ex),
        plan: item,
        prediction,
        step_kg: stepKg,
        layer1: {
          tip: PlainLanguageAdapter.layer1(item, ex),
          ...(ex.meta_obj.media_query ? { media_query: ex.meta_obj.media_query } : {}),
        },
        layer2: {
          ...PlainLanguageAdapter.layer2(item, ex, mem),
          e1rm: mem?.e1rm ?? null,
        },
        substitutes: [...new Set([item.ex_id, ...(exercises.get(item.ex_id)?.meta_obj.substitutes ?? [])])]
          .filter(
            (id) => exercises.has(id) && !planItems.some((other) => other !== item && other.ex_id === id),
          )
          .map((sid) => ({ id: sid, name: exercises.get(sid)?.name ?? sid }))
          .filter((s) => s.id !== ex.id),
        done,
      });
    }
    return out;
  } finally {
    baseline.dispose();
    adaptive.dispose();
  }
}

export const sessionService = {
  async getToday(userId: string, opts?: { date?: string; dayKey?: string }): Promise<SessionDTO> {
    const date = opts?.date ?? todayBogota();
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

    const { active_plan_id, plan_start_date, day_moves, deload_flag, deload_until } = user.state_obj;
    if (!active_plan_id || !plan_start_date) return emptySession(date, true);

    const plan = await planService.getPlan(active_plan_id);
    if (!plan) return emptySession(date, true);

    const week = weekOf(plan_start_date, date);
    if (week > plan.weeks_total) return emptySession(date, true);

    const siblingDays = dayKeysFor(plan, date, day_moves);
    if (siblingDays.length === 0) {
      return {
        ...emptySession(date, false),
        week,
        weeks_total: plan.weeks_total,
      };
    }

    const dayKey = opts?.dayKey && siblingDays.includes(opts.dayKey) ? opts.dayKey : siblingDays[0]!;

    const [logs, exercises] = await Promise.all([
      userRepo.getLogs(userId, { date }),
      userRepo.getExercises(),
    ]);

    const log = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === dayKey,
    );
    const summary =
      log?.closed_at && !log.log_obj.pending_close
        ? {
            ...weeklySummary(log, await userRepo.getLogs(userId, { date: addDays(date, -7) })),
            records: log.log_obj.records,
          }
        : undefined;
    const autoDeload = Boolean(deload_flag && (!deload_until || date <= deload_until));
    const isDeload = plan.plan_obj.deload_weeks.includes(week) || autoDeload;

    const items = buildSessionItems(user, plan, week, dayKey, date, isDeload, log, exercises);
    const optional_pm = optionalAfternoon(plan, siblingDays);
    const morning =
      optional_pm === dayKey
        ? logs.find(
            (l) =>
              belongs(l, user.state_obj) &&
              l.session_date === date &&
              l.day_key === dayKey.replace(/_pm$/, '_am') &&
              l.log_obj.reported,
          )
        : undefined;

    return {
      date,
      week,
      weeks_total: plan.weeks_total,
      day_key: dayKey,
      day_label: dayLabelFor(date, dayKey),
      sibling_days: siblingDays,
      is_deload: isDeload,
      optional_pm,
      morning_checkin: morning?.log_obj.checkin,
      status: log?.status ?? null,
      editable: !log?.closed_at,
      closed: Boolean(summary),
      summary,
      correctable: Boolean(
        log?.log_obj.prior &&
        summary &&
        isLogEditable(log) &&
        user.state_obj.receipts?.at(-1) === (log.log_obj.receipt ?? log.id),
      ),
      checkin: log?.log_obj.reported ? log.log_obj.checkin : undefined,
      run_id: user.state_obj.run_id ?? plan.id,
      items,
      extras: {},
      plan_finished: false,
    };
  },

  async saveSet(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string; set: SetLog },
  ): Promise<{ ok: true }> {
    const date = input.date ?? todayBogota();
    const { user, plan, week } = await loadActiveContext(userId, date, input.day_key);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const logs = await userRepo.getLogs(userId, { date });
    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (existing?.closed_at) {
      await this.close(userId, input, input.set);
      return { ok: true };
    }

    const prevSets = existing?.log_obj.sets ?? [];
    const original = prevSets.find((s) => s.id === input.set.id);
    if (original && (original.ex_id !== input.set.ex_id || original.set_idx !== input.set.set_idx)) {
      throw new AppError('bad_slot', 'Esta serie ya está asignada a otro ejercicio.', 409);
    }
    const allowed = buildSessionItems(
      user,
      plan,
      week,
      input.day_key,
      date,
      plan.plan_obj.deload_weeks.includes(week) ||
        Boolean(
          user.state_obj.deload_flag && (!user.state_obj.deload_until || date <= user.state_obj.deload_until),
        ),
      existing,
      await userRepo.getExercises(),
    );
    const item = allowed.find((it) => it.ex_id === input.set.ex_id);
    if (
      !item ||
      input.set.set_idx > item.prediction.sets ||
      prevSets.some(
        (s) => s.id !== input.set.id && s.ex_id === input.set.ex_id && s.set_idx === input.set.set_idx,
      )
    ) {
      throw new AppError('bad_slot', 'Revisa la serie. El ejercicio o la posición ya cambiaron.', 409);
    }
    const nextSets = prevSets.filter((s) => s.id !== input.set.id);
    nextSets.push(prescribedEffort(input.set, item.prediction.rir));
    nextSets.sort((a, b) => a.set_idx - b.set_idx);

    await userRepo.upsertLog({
      ...(existing?.id ? { id: existing.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      session_date: date,
      week_num: week,
      day_key: input.day_key,
      status: existing?.status ?? null,
      log_obj: {
        ...existing?.log_obj,
        run_id: user.state_obj.run_id,
        sets: nextSets,
        checkin: existing?.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
        ...(existing?.log_obj.body_kg !== undefined ? { body_kg: existing.log_obj.body_kg } : {}),
        swaps: { ...existing?.log_obj.swaps, [item.original_ex_id]: item.ex_id },
      },
      closed_at: existing?.closed_at ?? null,
    });

    return { ok: true };
  },

  async undo(userId: string, input: { date: string; day_key: string; run_id: string; id: string }) {
    const { user, plan } = await loadActiveContext(userId, input.date, input.day_key);
    const log = (await userRepo.getLogs(userId, { date: input.date })).find(
      (l) => belongs(l, user.state_obj) && l.day_key === input.day_key,
    );
    if (!log || (user.state_obj.run_id ?? plan.id) !== input.run_id || log.closed_at) {
      throw new AppError('locked', 'Esta sesión cambió o está cerrada.', 409);
    }
    const target = log.log_obj.sets.find((s) => s.id === input.id);
    if (!target) return { ok: true };
    if (log.log_obj.sets.some((s) => s.ex_id === target.ex_id && s.set_idx > target.set_idx)) {
      throw new AppError('not_last', 'Deshaz primero la última serie.');
    }
    await userRepo.upsertLog({
      ...log,
      log_obj: { ...log.log_obj, sets: log.log_obj.sets.filter((s) => s.id !== target.id) },
    });
    return { ok: true };
  },

  async saveCheckIn(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string; checkin: CheckIn; body_kg?: number },
  ): Promise<{ ok: true; status: Readiness }> {
    const date = input.date ?? todayBogota();
    const { user, plan, week } = await loadActiveContext(userId, date, input.day_key);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const logs = await userRepo.getLogs(userId, { date });
    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (existing?.closed_at) {
      throw new AppError('edit_locked', 'La sesión ya está cerrada.', 403);
    }

    const readiness = new ReadinessEngine();
    const { status } = readiness.compute({ checkin: input.checkin, perf: [] });
    readiness.dispose();

    await userRepo.upsertLog({
      ...(existing?.id ? { id: existing.id } : {}),
      user_id: userId,
      plan_id: plan.id,
      session_date: date,
      week_num: week,
      day_key: input.day_key,
      status,
      log_obj: {
        ...existing?.log_obj,
        run_id: user.state_obj.run_id,
        reported: true,
        sets: existing?.log_obj.sets ?? [],
        checkin: input.checkin,
        ...(input.body_kg !== undefined
          ? { body_kg: input.body_kg }
          : existing?.log_obj.body_kg !== undefined
            ? { body_kg: existing.log_obj.body_kg }
            : {}),
        swaps: existing?.log_obj.swaps ?? {},
      },
      closed_at: existing?.closed_at ?? null,
    });

    if (input.body_kg !== undefined) {
      await userRepo.saveState(userId, {
        ...user.state_obj,
        body_weights: upsertBodyWeight(user.state_obj.body_weights, date, input.body_kg),
      });
    }

    return { ok: true, status };
  },

  async logWeight(userId: string, bodyKg: number, date = todayBogota()): Promise<{ ok: true }> {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);
    await userRepo.saveState(userId, {
      ...user.state_obj,
      body_weights: upsertBodyWeight(user.state_obj.body_weights, date, bodyKg),
    });
    return { ok: true };
  },

  async close(
    userId: string,
    input: { date?: string; run_id?: string; day_key: string },
    correction?: SetLog,
  ): Promise<{ status: Readiness; next: { deload_triggered: boolean; message: string } }> {
    const date = input.date ?? todayBogota();
    const { user, plan, week } = await loadActiveContext(userId, date, input.day_key);
    if (input.run_id && input.run_id !== (user.state_obj.run_id ?? plan.id)) {
      throw new AppError('changed_plan', 'El registro pertenece a otro ciclo.', 409);
    }

    const logs = await userRepo.getLogs(userId, { from: addDays(date, -6) });
    const existing = logs.find(
      (l) => belongs(l, user.state_obj) && l.session_date === date && l.day_key === input.day_key,
    );
    if (!existing?.log_obj.sets.length) {
      throw new AppError('no_sets', 'Registra al menos una serie antes de terminar la sesión.', 400);
    }
    const retry = Boolean(existing.log_obj.pending_close);
    if (correction && !retry) {
      const old = existing.log_obj.sets.find((s) => s.id === correction.id);
      if (
        !old ||
        old.set_idx !== correction.set_idx ||
        old.ex_id !== correction.ex_id ||
        !existing.log_obj.prior ||
        user.state_obj.receipts?.at(-1) !== (existing.log_obj.receipt ?? existing.id)
      ) {
        throw new AppError('locked', 'Solo puedes corregir una serie de tu último cierre.', 409);
      }
      existing.log_obj = {
        ...existing.log_obj,
        sets: existing.log_obj.sets.map((s) =>
          s.id === correction.id ? { ...correction, done_at: s.done_at } : s,
        ),
      };
    }
    if (!correction && existing.closed_at && !retry)
      return {
        status: existing.status ?? 'solid',
        next: {
          deload_triggered: false,
          message: 'Sesión guardada.',
        },
      };
    if (!retry && !isLogEditable(existing)) {
      throw new AppError('edit_locked', 'Esta sesión ya superó las 24 h de edición.', 403);
    }

    const byEx = new Map<string, SetLog[]>();
    for (const s of existing.log_obj.sets) {
      byEx.set(s.ex_id, [...(byEx.get(s.ex_id) ?? []), s]);
    }

    const prior = existing.log_obj.prior ?? {
      memory: Object.fromEntries(Object.entries(user.state_obj.e1rm_map).filter(([id]) => byEx.has(id))),
      flag: user.state_obj.deload_flag,
      until: user.state_obj.deload_until,
    };
    if (existing.log_obj.prior) {
      const map = { ...user.state_obj.e1rm_map };
      for (const id of byEx.keys()) delete map[id];
      user.state_obj = {
        ...user.state_obj,
        e1rm_map: { ...map, ...prior.memory },
        deload_flag: prior.flag,
        deload_until: prior.until,
      };
    }
    const adaptive = new AdaptiveEngine({ today: date, level: user.level });
    const readiness = new ReadinessEngine();

    try {
      const targets = buildSessionItems(
        user,
        plan,
        week,
        input.day_key,
        date,
        plan.plan_obj.deload_weeks.includes(week) ||
          Boolean(
            user.state_obj.deload_flag &&
            (!user.state_obj.deload_until || date <= user.state_obj.deload_until),
          ),
        existing,
        await userRepo.getExercises(),
      );
      // Recupera también operaciones de versiones antiguas y correcciones de un cierre.
      const goals = new Map(targets.map((t) => [t.ex_id, t.prediction.rir]));
      byEx.clear();
      existing.log_obj.sets = existing.log_obj.sets.map((s) => {
        const set = prescribedEffort(s, goals.get(s.ex_id) ?? s.rir);
        byEx.set(set.ex_id, [...(byEx.get(set.ex_id) ?? []), set]);
        return set;
      });
      const nextMap: Record<string, ExerciseMemory> = { ...user.state_obj.e1rm_map };
      const perfSamples: ReadinessPerfSample[] = [];
      let weekDrops = 0;
      const records: string[] = [];

      for (const [exId, sets] of byEx.entries()) {
        if (!isStrength(exId)) continue;
        const rawPrev = nextMap[exId];
        // Idempotencia ante re-cierre el mismo día: evita duplicar muestra en EWMA
        const prev = rawPrev
          ? { ...rawPrev, samples: rawPrev.samples.filter((s) => s.date !== date) }
          : undefined;

        const sessionMax = Math.max(
          ...sets.filter((s) => s.reps > 0).map((s) => epley(s.kg, s.reps, s.rir)),
          0,
        );
        if (rawPrev && sessionMax > 0) {
          if (rawPrev.samples.length && sessionMax > Math.max(...rawPrev.samples.map((s) => s.e1rm)) + 0.01) {
            records.push(targets.find((it) => it.ex_id === exId)?.name ?? exId);
          }
          perfSamples.push({ session_e1rm: sessionMax, ewma_prev: rawPrev.ewma, sd: rawPrev.sd });
          if (sessionMax < rawPrev.ewma * DROP_TOLERANCE) weekDrops += 1;
        }

        const target = targets.find((it) => it.ex_id === exId);
        const updated = adaptive.updateMemory(
          prev,
          sets,
          date,
          target?.prediction.sets ?? Infinity,
          target?.plan.technique,
        );
        if (updated) nextMap[exId] = updated;
      }

      // Contabiliza caídas de otras sesiones cerradas esta misma semana
      for (const other of logs) {
        if (
          !belongs(other, user.state_obj) ||
          !other.closed_at ||
          other.id === existing.id ||
          other.week_num !== week ||
          other.plan_id !== plan.id
        )
          continue;
        const otherByEx = new Map<string, SetLog[]>();
        for (const s of other.log_obj.sets) {
          otherByEx.set(s.ex_id, [...(otherByEx.get(s.ex_id) ?? []), s]);
        }
        for (const [exId, sets] of otherByEx.entries()) {
          const mem = nextMap[exId];
          const top = Math.max(...sets.filter((s) => s.reps > 0).map((s) => epley(s.kg, s.reps, s.rir)), 0);
          if (mem && top > 0 && top < mem.ewma * DROP_TOLERANCE) weekDrops += 1;
        }
      }

      const { status } = readiness.compute({
        checkin: existing.log_obj.checkin ?? { ...CHECKIN_DEFAULTS },
        perf: perfSamples,
      });

      const triggerDeload =
        !plan.plan_obj.deload_weeks.includes(week) &&
        adaptive.needsDeload(
          [...byEx.keys()].flatMap((id) => (nextMap[id] ? [nextMap[id]] : [])),
          weekDrops,
        );

      const expiredDeload = Boolean(user.state_obj.deload_until && date > user.state_obj.deload_until);

      // El cierre se puede reanudar tras una interrupción entre tabla de sesiones y perfil.
      const receipt = retry ? (existing.log_obj.receipt ?? existing.id) : crypto.randomUUID();
      const sealed = retry
        ? existing
        : await userRepo.upsertLog({
            ...existing,
            status,
            closed_at: existing.closed_at ?? new Date().toISOString(),
            log_obj: {
              ...existing.log_obj,
              deload:
                plan.plan_obj.deload_weeks.includes(week) ||
                Boolean(prior.flag && (!prior.until || date <= prior.until)),
              records,
              prior,
              receipt,
              pending_close: true,
            },
          });
      const receipts = user.state_obj.receipts ?? [];
      if (!receipts.includes(receipt)) {
        await userRepo.saveState(userId, {
          ...user.state_obj,
          receipts: [...receipts.slice(-63), receipt],
          e1rm_map: nextMap,
          deload_flag: triggerDeload ? true : expiredDeload ? false : user.state_obj.deload_flag,
          deload_until: triggerDeload ? addDays(date, 7) : expiredDeload ? null : user.state_obj.deload_until,
        });
      }
      await userRepo.upsertLog({ ...sealed, log_obj: { ...sealed.log_obj, pending_close: false } });
      return {
        status,
        next: {
          deload_triggered: triggerDeload,
          message: triggerDeload
            ? 'Activamos semana ligera de recuperación por caída acumulada de rendimiento.'
            : 'Datos guardados. Tu próximo entrenamiento ya quedó ajustado.',
        },
      };
    } finally {
      adaptive.dispose();
      readiness.dispose();
    }
  },
};
