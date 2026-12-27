import { responseStats } from '@/engines/repFeedback';
import { gymActivity } from '@/engines/gymActivity';
import { homeActivity } from '@/engines/homeActivity';
import { weekReview } from '@/engines/weekReview';
import { cycleAt } from '@/engines/returnPlan';
import 'server-only';
import { cardiacInsights } from '@/engines/cardio';
import { weeklySets } from '@/engines/VolumeMatrixEngine';
import { PROJECTION_WEEKS, STREAK_DAYS } from '@/config/constants';
import { AdaptiveEngine, NutritionEngine, VolumeMatrixEngine, addDays } from '@/engines';
import { fatigueSignals } from '@/engines/fatigue';
import { diagnose, trainingInsights } from '@/engines/insights';
import { attendance } from '@/engines/adherence';
import { belongs, catalog } from '@/lib/cycle';
import { isStrength } from '@/engines/units';
import { todayBogota } from '@/lib/calendar';
import { AppError } from '@/lib/http';
import { planService } from '@/services/planService';
import { userRepo } from '@/services/userRepo';
import type { ProgressDTO, Readiness, StrengthSeries } from '@/types/contracts';

const STATUS_RANK: Record<Readiness, number> = { fire: 3, solid: 2, tired: 1 };

export const progressService = {
  async get(userId: string): Promise<ProgressDTO> {
    const user = await userRepo.getPublic(userId);
    if (!user) throw new AppError('user_not_found', 'Usuario no encontrado.', 404);

    const today = todayBogota();
    const fromDate = addDays(today, -(STREAK_DAYS - 1));
    const since = user.state_obj.plan_start_date;
    const cycle = cycleAt(user.state_obj, today);
    // Extender la ventana si una pausa separa la semana en curso de la anterior.
    let previous = addDays(today,-14);
    for (const pause of [...cycle.pauses].reverse()) {
      if (pause.date<=today && pause.date>=previous) previous=addDays(previous,-pause.days);
    }
    const detailFrom = previous<fromDate && since && since<fromDate ? (previous<since ? since : previous) : fromDate;
    const planId = user.state_obj.active_plan_id;
    const [logs, base, plan, overrides, earlier] = await Promise.all([
      userRepo.getLogs(userId, { progressOnly: true, homeSwaps: !!user.state_obj.active_bodyweight, from: detailFrom }),
      userRepo.getExercises(),
      user.state_obj.active_plan_id ? planService.getPlan(user.state_obj.active_plan_id) : null,
      planId ? userRepo.getPlanOverrides(userId, planId) : null,
      planId && since && since<detailFrom
        ? userRepo.earlierVisits(userId,planId,user.state_obj.run_id,since,detailFrom) : [],
    ]);

    const exercises = catalog(plan, base);
    const rawWeek = user.state_obj.plan_start_date ? cycle.week : 1;
    const week = plan ? Math.min(plan.weeks_total, rawWeek) : rawWeek;

    // 1) Volumen semanal fraccional (series realizadas esta semana del plan activo)
    const planLogs = plan ? logs.filter((l) => belongs(l, user.state_obj)) : logs;
    const setsByEx = weeklySets(planLogs, week, undefined, true);
    const volEngine = new VolumeMatrixEngine({
      exercises: Array.from(exercises.values()),
      priority: plan?.plan_obj.priority,
    });
    const volume = volEngine.compute(setsByEx);
    if (plan && !plan.plan_obj.bodyweight) {
      const cutoff = addDays(today, -7);
      const comparable = week > 1 && rawWeek === week && !cycle.returning &&
        !cycle.pauses.some(p => p.date > addDays(today,-14)) &&
        cycleAt(user.state_obj,cutoff).week === week - 1;
      const previous = comparable
        ? volEngine.compute(weeklySets(planLogs.filter(l => l.session_date <= cutoff), week-1, undefined, true))
        : [];
      gymActivity(volume,planLogs,exercises,week,today,previous);
    }
    volEngine.dispose();

    // 2) Racha de los últimos 84 días
    const statusByDate = new Map<string, Readiness>();
    for (const log of logs) {
      if (!log.log_obj.sets.length || log.log_obj.pending_close || !log.status || !log.closed_at || log.session_date < fromDate) continue;
      const prev = statusByDate.get(log.session_date);
      if (!prev || STATUS_RANK[log.status] > STATUS_RANK[prev]) {
        statusByDate.set(log.session_date, log.status);
      }
    }
    const streak: ProgressDTO['streak'] = [];
    for (let i = 0; i < STREAK_DAYS; i++) {
      const d = addDays(fromDate, i);
      streak.push({ date: d, status: statusByDate.get(d) ?? 'rest' });
    }

    // 3) Series de fuerza + proyección 4 semanas (historial acotado por ejercicio)
    const planExOrder = new Set<string>();
    if (plan) {
      for (const weekDays of Object.values(plan.plan_obj.weeks)) {
        for (const items of Object.values(weekDays)) {
          for (const it of items) planExOrder.add(it.ex_id);
        }
      }
    }

    const adaptive = new AdaptiveEngine({ today });
    const candidateIds = Object.keys(user.state_obj.e1rm_map).sort((a, b) => {
      const aIn = planExOrder.has(a) ? 0 : 1;
      const bIn = planExOrder.has(b) ? 0 : 1;
      if (aIn !== bIn) return aIn - bIn;
      const lenDiff =
        (user.state_obj.e1rm_map[b]?.samples.length ?? 0) - (user.state_obj.e1rm_map[a]?.samples.length ?? 0);
      return lenDiff;
    });

    const strength: StrengthSeries[] = [];
    for (const exId of candidateIds.filter(isStrength)) {
      const mem = user.state_obj.e1rm_map[exId];
      if (!mem || mem.samples.length === 0) continue;
      const perDay = new Map<string,(typeof mem.samples)[number]>();
      for (const sample of mem.samples) {
        const prior = perDay.get(sample.date);
        if (!prior || prior.partial || prior.test || (!sample.partial && !sample.test))
          perDay.set(sample.date,sample);
      }
      const points = [...perDay.values()].sort((a,b)=>a.date.localeCompare(b.date));
      const analysis = diagnose(points);
      const last = points.at(-1);
      const fit = analysis.forecast;
      strength.push({
        analysis,
        feedback:responseStats(mem),
        ex_id: exId,
        name: exercises.get(exId)?.name ?? exId,
        points,
        pending: Boolean(mem.pending_jump),
        projection:
          !fit || mem.pending_jump || !last || last.partial || last.test
            ? []
            : adaptive.project({ ...mem, updated:last.date, ewma:fit.anchor, slope:fit.slope }, PROJECTION_WEEKS).filter(p=>p.date>today),
        slope_week: mem.slope,
      });
    }
    adaptive.dispose();

    // 4) Nutrición y tendencia de peso corporal
    const nutEngine = new NutritionEngine();
    const nutrition = nutEngine.compute({
      today,
      goal: overrides?.goal ?? user.state_obj.active_goal ?? 'muscle',
      weight_kg: user.weight_kg,
      body_weights: user.state_obj.body_weights,
      start_date: user.state_obj.plan_start_date ?? undefined,
    });
    nutEngine.dispose();

    // 5) Resumen
    const {
      completed: doneSessions,
      total: totalSessions,
      scheduled,
      covered,
    } = attendance(plan, user.state_obj, planLogs, today, earlier);
    if (nutrition.rapidLoss && plan) {
      const recent = addDays(today, -27);
      const measured = new Map<string, Set<string>>();
      for (const l of planLogs) {
        if (
          !l.closed_at ||
          l.log_obj.pending_close ||
          l.log_obj.retroactive ||
          l.log_obj.deload ||
          l.session_date < recent ||
          plan.plan_obj.deload_weeks.includes(l.week_num)
        )
          continue;
        for (const s of l.log_obj.sets) {
          if (!measured.has(s.ex_id)) measured.set(s.ex_id, new Set());
          measured.get(s.ex_id)!.add(l.session_date);
        }
      }
      const falling = strength.find((s) => {
        const ex = exercises.get(s.ex_id);
        const key =
          ex?.is_compound ||
          Object.entries(ex?.meta_obj.muscles ?? {}).some(
            ([m, w]) => w === 1 && plan.plan_obj.priority[m as keyof typeof plan.plan_obj.priority] === 1,
          );
        return key && diagnose(s.points.filter((p) => measured.get(s.ex_id)?.has(p.date))).declining;
      });
      if (falling)
        nutrition.performanceAlert =
          'Estás perdiendo peso más rápido de lo previsto y bajó tu rendimiento en ' +
          falling.name +
          '. Revisa tu alimentación y descanso antes de cambiar las cargas.';
    }
    const cardio = cardiacInsights(logs);
    return {
      ...(cardio ? { cardio: { ...cardio, name: exercises.get(cardio.exercise)?.name ?? 'Ejercicio' } } : {}),
      profile: { weight_kg: user.weight_kg, height_cm: user.height_cm, level: user.level },
      ...(plan ? {review:{...weekReview(planLogs,user.state_obj,today,exercises),scheduled,covered}} : {}),
      insights: trainingInsights(planLogs, scheduled, covered, earlier),
      fatigue: plan ? fatigueSignals(planLogs, plan.plan_obj.deload_weeks) : [],
      week,
      volume,
      homeZones: plan?.plan_obj.bodyweight ? homeActivity(plan,week,planLogs,exercises,user.state_obj.custom_swaps,today) : undefined,
      streak,
      strength,
      nutrition,
      summary: {
        done_sessions: doneSessions,
        total_sessions: totalSessions,
        fire_days: streak.filter((l) => l.status === 'fire').length,
        tired_days: streak.filter((l) => l.status === 'tired').length,
      },
    };
  },
};
