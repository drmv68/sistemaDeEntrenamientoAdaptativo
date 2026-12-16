import { MUSCLE_LABEL } from '@/config/muscles';
import { addDays, roundTo } from '@/engines/math';
import { BaseEngine } from '@/engines/BaseEngine';
import type { Exercise, MuscleId, PlanItem, Priority, TurnMoveMode } from '@/types/contracts';

export interface AdvisorDay {
  date: string;
  turns: {
    key: string;
    label: string;
    started: boolean;
    items: PlanItem[];
    slot?: 'am' | 'pm';
  }[];
}

export interface ScheduleAdvisorConfig {
  exercises: Map<string, Exercise>;
  priority?: Partial<Record<MuscleId, Priority>>;
  intervalSec: number | null; // mediana real de tiempo entre series (insights.interval)
  shifts: { turn: string; sessions: number; fire: number }[];
  hasLateFatigue: boolean;
  high?: MuscleId[];
}

export interface ScheduleAdvisorInput {
  week: AdvisorDay[];
  from_date: string;
  from_key: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ModeOption {
  mode: TurnMoveMode;
  label: string;
  recommended: boolean;
  risk: RiskLevel;
  headline: string;
  tech: string;
  estimated_minutes: number;
  overlap_pct: number;
  slot_suggestion?: {
    slot: 'am' | 'pm';
    note: string;
  };
}

export interface TargetDayAdvice {
  date: string;
  is_same_day: boolean;
  is_free: boolean;
  score: number; // mayor = mejor opción
  badge: 'Mejor opción' | 'Buena opción' | 'Con precaución' | 'Riesgoso';
  summary: string;
  tech: string;
  target_turns: { key: string; label: string; started: boolean }[];
  modes: ModeOption[];
}

export interface ScheduleAdvisorOutput {
  from_date: string;
  from_key: string;
  candidates: TargetDayAdvice[];
  best_date: string | null;
}

const DEFAULT_INTERVAL_SEC = 150;
const MERGE_DURATION_LIMIT_MIN = 90;

function muscleVector(items: readonly PlanItem[], exercises: Map<string, Exercise>): Map<MuscleId, number> {
  const vec = new Map<MuscleId, number>();
  for (const item of items) {
    const ex = exercises.get(item.ex_id);
    if (!ex) continue;
    for (const [m, w] of Object.entries(ex.meta_obj.muscles) as [MuscleId, 1 | 0.5 | undefined][]) {
      if (w === 1 || w === 0.5) {
        vec.set(m, (vec.get(m) ?? 0) + item.sets * w);
      }
    }
  }
  return vec;
}

/**
 * Índice de solapamiento ponderado entre dos vectores musculares (0..100 %).
 * Usa similitud coseno ponderada para evitar sesgo por tamaño de sesión.
 */
export function muscleOverlapPct(
  a: Map<MuscleId, number>,
  b: Map<MuscleId, number>,
): { pct: number; shared: MuscleId[] } {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const shared: MuscleId[] = [];
  for (const [m, va] of a.entries()) {
    normA += va * va;
    const vb = b.get(m) ?? 0;
    if (vb > 0) {
      dot += va * vb;
      shared.push(m);
    }
  }
  for (const vb of b.values()) normB += vb * vb;
  if (normA === 0 || normB === 0) return { pct: 0, shared: [] };
  const pct = Math.round((dot / (Math.sqrt(normA) * Math.sqrt(normB))) * 100);
  shared.sort((m1, m2) => (b.get(m2) ?? 0) + (a.get(m2) ?? 0) - ((b.get(m1) ?? 0) + (a.get(m1) ?? 0)));
  return { pct, shared };
}

function estimateMinutes(items: readonly PlanItem[], intervalSec: number): number {
  const sets = items.reduce((sum, it) => sum + it.sets, 0);
  if (sets === 0) return 0;
  return Math.max(10, Math.round((sets * intervalSec) / 60));
}

function deduplicatedMerge(a: readonly PlanItem[], b: readonly PlanItem[]): PlanItem[] {
  const byEx = new Map<string, PlanItem>();
  for (const it of [...a, ...b]) {
    const prev = byEx.get(it.ex_id);
    if (!prev || it.sets > prev.sets) byEx.set(it.ex_id, it);
  }
  return [...byEx.values()];
}

export class ScheduleAdvisorEngine extends BaseEngine<
  ScheduleAdvisorConfig,
  ScheduleAdvisorInput,
  ScheduleAdvisorOutput
> {
  compute(input: ScheduleAdvisorInput): ScheduleAdvisorOutput {
    const interval = this.cfg.intervalSec ?? DEFAULT_INTERVAL_SEC;
    const byDate = new Map(input.week.map((d) => [d.date, d]));
    const srcDay = byDate.get(input.from_date);
    const srcTurn = srcDay?.turns.find((t) => t.key === input.from_key);
    if (!srcDay || !srcTurn || srcTurn.started) {
      return { from_date: input.from_date, from_key: input.from_key, candidates: [], best_date: null };
    }

    const srcVec = muscleVector(srcTurn.items, this.cfg.exercises);
    const srcMin = estimateMinutes(srcTurn.items, interval);

    // Analizar afinidad AM/PM como sugerencia OPCIONAL (nunca decisión automática)
    const amStat = this.cfg.shifts.find((s) => s.turn === 'AM');
    const pmStat = this.cfg.shifts.find((s) => s.turn === 'PM');
    const amRate = amStat && amStat.sessions >= 2 ? amStat.fire / amStat.sessions : null;
    const pmRate = pmStat && pmStat.sessions >= 2 ? pmStat.fire / pmStat.sessions : null;
    const slotSuggestion: ModeOption['slot_suggestion'] =
      amRate !== null && pmRate !== null && Math.abs(amRate - pmRate) >= 0.15
        ? amRate > pmRate
          ? {
              slot: 'am',
              note: `Sugerencia opcional: en tu historial rindes más en AM (${Math.round(amRate * 100)}% On Fire vs ${Math.round(pmRate * 100)}% en PM), pero tú eliges el orden según tu plan.`,
            }
          : {
              slot: 'pm',
              note: `Sugerencia opcional: en tu historial rindes más en PM (${Math.round(pmRate * 100)}% On Fire vs ${Math.round(amRate * 100)}% en AM), pero tú eliges el orden según tu plan.`,
            }
        : {
            slot: 'pm',
            note: 'Sugerencia opcional: puedes elegir qué turno hacer en la mañana y cuál en la tarde según la prioridad de tu plan.',
          };

    const candidates: TargetDayAdvice[] = [];

    for (const day of input.week) {
      const isSameDay = day.date === input.from_date;
      const otherTurnsOnSameDay = isSameDay
        ? day.turns.filter((t) => t.key !== input.from_key && !t.started)
        : [];
      if (isSameDay && otherTurnsOnSameDay.length === 0) continue;

      const availableTurns = isSameDay ? otherTurnsOnSameDay : day.turns.filter((t) => !t.started);
      const anyClosed = day.turns.some((t) => t.started);
      if (!isSameDay && anyClosed && availableTurns.length === 0) continue;

      // Revisión de días vecinos (D-1 y D+1) excluyendo el propio día origen
      const neighborDates = [addDays(day.date, -1), addDays(day.date, 1)].filter(
        (d) => d !== input.from_date,
      );
      let maxNeighborOverlap = 0;
      const neighborMuscles = new Set<MuscleId>();
      for (const nd of neighborDates) {
        const nDay = byDate.get(nd);
        if (!nDay) continue;
        const nItems = nDay.turns.flatMap((t) => t.items);
        const ov = muscleOverlapPct(srcVec, muscleVector(nItems, this.cfg.exercises));
        if (ov.pct > maxNeighborOverlap) maxNeighborOverlap = ov.pct;
        for (const m of ov.shared.slice(0, 2)) neighborMuscles.add(m);
      }
      const neighborNames = [...neighborMuscles]
        .slice(0, 3)
        .map((m) => MUSCLE_LABEL[m])
        .join(', ');

      // Caso 1: Mismo día con dos turnos -> Intercambiar Mañana <-> Tarde
      if (isSameDay) {
        const swapMode: ModeOption = {
          mode: 'swap',
          label: 'Intercambiar Mañana ↔ Tarde',
          recommended: true,
          risk: 'low',
          headline: 'Invierte el orden de tus dos jornadas de hoy sin mover otros días.',
          tech: `Intercambia ${srcTurn.label} con ${otherTurnsOnSameDay[0]!.label} conservando el volumen semanal y el registro exacto de cada ejercicio.`,
          estimated_minutes: srcMin,
          overlap_pct: 0,
        };
        candidates.push({
          date: day.date,
          is_same_day: true,
          is_free: false,
          score: 92,
          badge: 'Buena opción',
          summary: 'Cambiar tu turno de la mañana por el de la tarde (o viceversa).',
          tech: swapMode.tech,
          target_turns: availableTurns.map((t) => ({ key: t.key, label: t.label, started: t.started })),
          modes: [swapMode],
        });
        continue;
      }

      // Caso 2: Día libre
      const isFree = day.turns.length === 0;
      if (isFree) {
        const risk: RiskLevel = maxNeighborOverlap >= 50 ? 'medium' : 'low';
        const score = 100 - Math.round(maxNeighborOverlap * 0.55);
        const moveMode: ModeOption = {
          mode: 'move',
          label: 'Mover a este día libre',
          recommended: true,
          risk,
          headline:
            risk === 'low'
              ? 'Día libre limpio: tus músculos llegan descansados.'
              : `Día libre, pero repite ${neighborNames || 'músculos'} con un día pegado.`,
          tech: `Solapamiento con días vecinos (D-1/D+1): ${maxNeighborOverlap} %. Duración estimada: ~${srcMin} min (${interval} s/serie).`,
          estimated_minutes: srcMin,
          overlap_pct: maxNeighborOverlap,
        };
        candidates.push({
          date: day.date,
          is_same_day: false,
          is_free: true,
          score,
          badge: risk === 'low' ? 'Mejor opción' : 'Con precaución',
          summary: moveMode.headline,
          tech: moveMode.tech,
          target_turns: [],
          modes: [moveMode],
        });
        continue;
      }

      // Caso 3: Día ocupado -> Prioridad estricta: 1) Intercambiar, 2) Doble jornada, 3) Unir en una sola sesión
      const targetItems = availableTurns.flatMap((t) => t.items);
      const targetVec = muscleVector(targetItems, this.cfg.exercises);
      const directOverlap = muscleOverlapPct(srcVec, targetVec);
      const sharedNames = directOverlap.shared
        .slice(0, 3)
        .map((m) => MUSCLE_LABEL[m])
        .join(', ');
      const mergedItems = deduplicatedMerge(targetItems, srcTurn.items);
      const mergedMin = estimateMinutes(mergedItems, interval);
      const targetMin = estimateMinutes(targetItems, interval);

      // Evaluar Intercambiar (Prioridad #1)
      const swapRisk: RiskLevel = maxNeighborOverlap >= 55 ? 'medium' : 'low';
      const swapOption: ModeOption = {
        mode: 'swap',
        label: 'Intercambiar turnos',
        recommended: true,
        risk: swapRisk,
        headline:
          swapRisk === 'low'
            ? 'Prioridad recomendada: cruza ambos días sin sobrecargar ninguna sesión.'
            : `Cruza ambos días, aunque acerca ${neighborNames || 'grupos repetidos'} a un día vecino.`,
        tech: `Mantiene sesiones separadas (~${srcMin} min y ~${targetMin} min). Solapamiento con días adyacentes: ${maxNeighborOverlap} %. No altera el orden interno ni el motor de fatiga.`,
        estimated_minutes: srcMin,
        overlap_pct: maxNeighborOverlap,
      };

      // Evaluar Doble jornada (Prioridad #2)
      const canDouble = day.turns.length < 2;
      const doubleRisk: RiskLevel =
        directOverlap.pct >= 40 ? 'high' : directOverlap.pct >= 20 ? 'medium' : 'low';
      const doubleOption: ModeOption = {
        mode: 'double',
        label: 'Hacer doble jornada (AM y PM)',
        recommended: false,
        risk: doubleRisk,
        headline:
          doubleRisk === 'low'
            ? 'Músculos distintos: viable separar en mañana y tarde con buena calidad.'
            : `Atención: ambos turnos comparten ${sharedNames || 'músculos'} (${directOverlap.pct} %).`,
        tech: `Solapamiento directo: ${directOverlap.pct} %. Turnos separados de ~${targetMin} min y ~${srcMin} min. ${slotSuggestion.note}`,
        estimated_minutes: srcMin + targetMin,
        overlap_pct: directOverlap.pct,
        slot_suggestion: slotSuggestion,
      };

      // Evaluar Unir en una sola sesión (Prioridad #3 — análisis estricto de riesgo)
      const mergeRiskReasons: string[] = [];
      const overloaded = this.cfg.high?.filter((m) => targetVec.has(m));
      if (overloaded?.length)
        mergeRiskReasons.push(
          'ya acumulaste muchas series esta semana para ' + overloaded.map((m) => MUSCLE_LABEL[m]).join(', '),
        );
      if (directOverlap.pct >= 35) {
        mergeRiskReasons.push(`repite ${sharedNames || 'grupos musculares'} (${directOverlap.pct} %)`);
      }
      if (mergedMin > MERGE_DURATION_LIMIT_MIN) {
        mergeRiskReasons.push(
          `duraría ~${mergedMin} min (supera tu umbral de ${MERGE_DURATION_LIMIT_MIN} min)`,
        );
      }
      if (this.cfg.hasLateFatigue && mergedItems.length >= 7) {
        mergeRiskReasons.push('tienes señales recientes de fatiga al final de sesiones largas');
      }
      if (maxNeighborOverlap >= 45) {
        mergeRiskReasons.push(`choca con días vecinos (${maxNeighborOverlap} %)`);
      }

      const mergeRisk: RiskLevel =
        overloaded?.length || mergeRiskReasons.length >= 2 || directOverlap.pct >= 45 || mergedMin > 105
          ? 'high'
          : mergeRiskReasons.length === 1
            ? 'medium'
            : 'low';

      const mergeOption: ModeOption = {
        mode: 'merge',
        label: 'Unir en una sola sesión',
        recommended: false,
        risk: mergeRisk,
        headline:
          mergeRisk === 'high'
            ? `Riesgoso unir: ${mergeRiskReasons.join(' y ')}. Te conviene Intercambiar o usar Doble jornada.`
            : mergeRisk === 'medium'
              ? `Unión con precaución: ${mergeRiskReasons[0]}. Prioriza los primeros ejercicios.`
              : `Viable unir: músculos distintos y duración contenida (~${mergedMin} min).`,
        tech: `Fusión deduplicada: ${mergedItems.length} ejercicios (~${mergedMin} min a ${roundTo(interval, 1)} s/serie) · Solapamiento directo: ${directOverlap.pct} % · Vecinos: ${maxNeighborOverlap} %. Al unir se excluye esta sesión del detector de fatiga final para no sesgar tu ML.`,
        estimated_minutes: mergedMin,
        overlap_pct: directOverlap.pct,
      };

      const modes: ModeOption[] = canDouble
        ? [swapOption, doubleOption, mergeOption]
        : [swapOption, mergeOption];

      const score =
        swapRisk === 'low'
          ? 84 - Math.round(maxNeighborOverlap * 0.3)
          : 68 - Math.round(maxNeighborOverlap * 0.3);

      candidates.push({
        date: day.date,
        is_same_day: false,
        is_free: false,
        score,
        badge: score >= 75 ? 'Buena opción' : 'Con precaución',
        summary: swapOption.headline,
        tech: swapOption.tech,
        target_turns: availableTurns.map((t) => ({ key: t.key, label: t.label, started: t.started })),
        modes,
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates[0] && candidates[0].score >= 80) {
      candidates[0].badge = 'Mejor opción';
    }

    return {
      from_date: input.from_date,
      from_key: input.from_key,
      candidates,
      best_date: candidates[0]?.date ?? null,
    };
  }
}
