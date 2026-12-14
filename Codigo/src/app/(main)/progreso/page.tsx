'use client';
import { useEffect, useState } from 'react';
import { shortChip } from '@/lib/workoutDisplay';
import { COPY } from '@/config/copy';
import { dayLabelFor, todayBogota } from '@/lib/calendar';
import { enqueue, flush, initOfflineSync } from '@/lib/offlineQueue';
import type { ProgressDTO } from '@/types/contracts';
import { NutritionCard } from '@/ui/features/NutritionCard';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import { BodyMapSVG } from '@/ui/visuals/BodyMapSVG';
import { StreakCalendar } from '@/ui/visuals/StreakCalendar';
import { StrengthChart } from '@/ui/visuals/StrengthChart';

export default function ProgresoPage() {
  const { data: progress, loading, error, mutate, refetch } = useApi<ProgressDTO>('/api/progress');
  const [notice, setNotice] = useState('');
  useEffect(
    () =>
      initOfflineSync((result) => {
        setNotice(result.error ?? '');
        if (!result.remaining) void refetch();
      }),
    [refetch],
  );
  const [selectedEx, setSelectedEx] = useState(0);

  if (loading && !progress) {
    return (
      <main className="space-y-4">
        <Skeleton className="h-12" />
        <Skeleton className="h-20" />
        <Skeleton className="h-56" />
        <Skeleton className="h-44" />
      </main>
    );
  }

  if (!progress) {
    return (
      <main className="space-y-4">
        <Card className="space-y-3 py-8 text-center">
          <p className="text-sm font-medium">{error ?? COPY.errors.offline}</p>
          <Button onClick={() => void refetch()}>Reintentar</Button>
        </Card>
      </main>
    );
  }

  const currentSeries = progress.strength[selectedEx] ?? progress.strength[0];

  const insight = progress.insights;
  const analysis = currentSeries?.analysis;
  const stats = [
    { label: 'Sesiones', value: `${progress.summary.done_sessions}/${progress.summary.total_sessions}` },
    { label: 'On Fire', value: String(progress.summary.fire_days) },
    { label: 'Cansado', value: String(progress.summary.tired_days) },
    { label: 'Semana', value: String(progress.week) },
  ];

  const handleLogWeight = async (kg: number) => {
    mutate((prev) =>
      prev
        ? {
            ...prev,
            nutrition: {
              ...prev.nutrition,
              weekly_avg: [
                ...prev.nutrition.weekly_avg.filter((w) => w.week !== prev.week),
                { week: prev.week, kg },
              ],
            },
          }
        : prev,
    );

    const payload = { body_kg: kg, date: todayBogota() };
    try {
      enqueue({ id: 'weight-' + payload.date, url: '/api/progress', method: 'PATCH', body: payload });
      const result = await flush();
      setNotice(result.error ?? 'Peso guardado.');
      if (!result.remaining) await refetch();
    } catch {
      setNotice('No se pudo guardar el peso. Revisa el almacenamiento.');
      await refetch();
    }
  };

  return (
    <main className="space-y-4">
      <header>
        <p className="text-xs text-[#A1A1AA]">Resumen y proyección</p>
        <h1 className="text-xl font-semibold tracking-tight">{COPY.nav.progreso}</h1>
      </header>

      <section className="grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <Card key={s.label} className="p-3 text-center">
            <p className="text-base font-semibold tabular-nums">{s.value}</p>
            <p className="text-[10px] text-[#A1A1AA]">{s.label}</p>
          </Card>
        ))}
      </section>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{COPY.progress.body}</h2>
        <BodyMapSVG volume={progress.volume} />
      </Card>

      <Card className="space-y-3">
        <h2 className="text-sm font-semibold">{COPY.progress.streak}</h2>
        <StreakCalendar streak={progress.streak} />
      </Card>

      {progress.fatigue?.map((signal) => (
        <Card key={signal.date + signal.day} className="space-y-1.5 text-xs leading-5 text-zinc-300">
          <h2 className="text-sm font-medium text-amber-200">
            Posible fatiga al final · {dayLabelFor(signal.date, signal.day)}
          </h2>
          <p>
            En las dos últimas comparaciones, la fuerza estimada de los dos ejercicios finales bajó más del 5
            % ({signal.previous} % y {signal.late} %).
          </p>
          <p>
            Última sesión · {signal.date} · Los dos primeros variaron {signal.early} %. Revisa el descanso y
            el orden de los ejercicios.
          </p>
        </Card>
      ))}
      {currentSeries && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{COPY.progress.strength}</h2>
            {progress.strength.length > 1 && (
              <div className="flex min-w-0 gap-1 overflow-x-auto whitespace-nowrap">
                {progress.strength.map((st, i) => (
                  <button
                    key={st.ex_id}
                    title={st.name}
                    aria-label={st.name}
                    aria-pressed={i === selectedEx}
                    type="button"
                    onClick={() => setSelectedEx(i)}
                    className={`min-h-10 shrink-0 rounded-full px-2.5 py-1 text-[11px] border cursor-pointer ${
                      i === selectedEx ? 'border-[#10B981] text-[#10B981]' : 'border-white/10 text-[#A1A1AA]'
                    }`}
                  >
                    {shortChip(st.name)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <StrengthChart key={currentSeries.ex_id} series={currentSeries} />
          {analysis && (
            <div className="text-xs leading-5 text-zinc-400">
              <p>
                Confianza orientativa · {analysis.confidence} ({analysis.count} registros)
              </p>
              {analysis.mae !== null && (
                <p>
                  Error medio histórico · {analysis.mae} kg · {analysis.trend ? 'Tendencia' : 'Última marca'}
                </p>
              )}
              {analysis.stable && (
                <p>Fuerza estable en las últimas cuatro sesiones (variación de hasta 2 %).</p>
              )}
              {analysis.declining && (
                <p>Dos descensos seguidos. Revisa la técnica y el contexto de esas sesiones.</p>
              )}
            </div>
          )}
          <details className="text-xs text-zinc-400">
            <summary>Historial de fuerza estimada · {currentSeries.name}</summary>
            {currentSeries.points
              .slice()
              .reverse()
              .map((p, i) => (
                <p className="py-1" key={i}>
                  {p.date} · {p.e1rm} kg
                </p>
              ))}
          </details>
        </Card>
      )}

      {insight && (
        <Card className="space-y-2 text-sm">
          <h2 className="font-semibold">Tu ritmo de entrenamiento</h2>
          {insight.adherence !== null && <p>{insight.adherence} % de los turnos programados hasta hoy</p>}
          {insight.shifts
            .filter((t) => t.sessions)
            .map((t) => (
              <p key={t.turn}>
                {t.turn} · {t.sessions} sesiones · {t.fire} On Fire
              </p>
            ))}
          {insight.recent > 0 && (
            <p>
              Cansancio en {insight.tired} de tus últimas {insight.recent} sesiones
            </p>
          )}
          {insight.interval !== null && (
            <p className="text-xs text-zinc-400">
              Cuando mantuviste las repeticiones al mismo peso, la mediana entre registros fue{' '}
              {insight.interval} s. Incluye la ejecución.
            </p>
          )}
        </Card>
      )}
      <a href="/api/progress?export=1" download className="block py-3 text-center text-sm text-emerald-300">
        Descargar historial CSV
      </a>
      <p className="text-xs" role="status">
        {notice}
      </p>
      <NutritionCard nutrition={progress.nutrition} onLogWeight={(kg) => void handleLogWeight(kg)} />
    </main>
  );
}
