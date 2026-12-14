'use client';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { getMockProgress } from '@/lib/mockData';
import { NutritionCard } from '@/ui/features/NutritionCard';
import { Card } from '@/ui/primitives/Card';
import { BodyMapSVG } from '@/ui/visuals/BodyMapSVG';
import { StreakCalendar } from '@/ui/visuals/StreakCalendar';
import { StrengthChart } from '@/ui/visuals/StrengthChart';

export default function ProgresoPage() {
  const [progress, setProgress] = useState(() => getMockProgress());
  const [selectedEx, setSelectedEx] = useState(0);
  const currentSeries = progress.strength[selectedEx] ?? progress.strength[0];

  const stats = [
    { label: 'Sesiones', value: `${progress.summary.done_sessions}/${progress.summary.total_sessions}` },
    { label: 'On Fire', value: String(progress.summary.fire_days) },
    { label: 'Cansado', value: String(progress.summary.tired_days) },
    { label: 'Semana', value: String(progress.week) },
  ];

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

      {currentSeries && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{COPY.progress.strength}</h2>
            {progress.strength.length > 1 && (
              <div className="flex gap-1 overflow-x-auto">
                {progress.strength.map((st, i) => (
                  <button
                    key={st.ex_id}
                    type="button"
                    onClick={() => setSelectedEx(i)}
                    className={`rounded-full px-2.5 py-1 text-[11px] border cursor-pointer ${
                      i === selectedEx
                        ? 'border-[#10B981] text-[#10B981]'
                        : 'border-white/10 text-[#A1A1AA]'
                    }`}
                  >
                    {st.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <StrengthChart series={currentSeries} />
        </Card>
      )}

      <NutritionCard
        nutrition={progress.nutrition}
        onLogWeight={(kg) => {
          setProgress((prev) => ({
            ...prev,
            nutrition: {
              ...prev.nutrition,
              weekly_avg: [
                ...prev.nutrition.weekly_avg.slice(0, -1),
                { week: prev.week, kg },
              ],
            },
          }));
        }}
      />
    </main>
  );
}
