'use client';
import { ProgressBrief, StrengthBrief } from '@/ui/features/ProgressBrief';
import { Activity, ChevronDown, ChevronUp, Flame, Scale } from 'lucide-react';
import { useEffect, useState } from 'react';
import { COPY } from '@/config/copy';
import { dayLabelFor, todayBogota } from '@/lib/calendar';
import { enqueue, flush, initOfflineSync } from '@/lib/offlineQueue';
import { shortChip } from '@/lib/workoutDisplay';
import type { ProgressDTO } from '@/types/contracts';
import { ProfileEditor } from '@/ui/features/ProfileEditor';
import { SmartDisclosure } from '@/ui/disclosure/SmartDisclosure';
import { BottomSheet } from '@/ui/disclosure/BottomSheet';
import { UI_EVENTS, useAccount } from '@/ui/Account';
import { NutritionCard } from '@/ui/features/NutritionCard';
import { useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { Skeleton } from '@/ui/primitives/Skeleton';
import dynamic from 'next/dynamic';
const BodyMapSVG = dynamic(() => import('@/ui/visuals/BodyMapSVG').then(m=>m.BodyMapSVG));
import { StreakCalendar } from '@/ui/visuals/StreakCalendar';
import { StrengthChart } from '@/ui/visuals/StrengthChart';

type Tab = 'cuerpo' | 'fuerza' | 'ritmo';

export default function ProgresoPage() {
  const { sex } = useAccount();
  const { data: progress, loading, error, mutate, refetch } = useApi<ProgressDTO>('/api/progress');
  const [tab, setTab] = useState<Tab>('cuerpo');
  const [notice, setNotice] = useState('');
  const [selectedEx, setSelectedEx] = useState(0);
  const [editingProfile, setEditingProfile] = useState(false);
  useEffect(() => {
    const refresh = () => void refetch();
    window.addEventListener(UI_EVENTS.goalUpdated, refresh);
    window.addEventListener(UI_EVENTS.profileUpdated, refresh);
    return () => {
      window.removeEventListener(UI_EVENTS.goalUpdated, refresh);
      window.removeEventListener(UI_EVENTS.profileUpdated, refresh);
    };
  }, [refetch]);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(
    () =>
      initOfflineSync((result) => {
        setNotice(result.error ?? '');
        if (!result.remaining) void refetch();
      }),
    [refetch],
  );

  if (loading && !progress) {
    return (
      <main className="space-y-4">
        <Skeleton className="h-12" />
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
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
    { label: 'Turnos', value: `${progress.summary.done_sessions}/${progress.summary.total_sessions}` },
    { label: 'On Fire', value: String(progress.summary.fire_days) },
    { label: 'Cansado', value: String(progress.summary.tired_days) },
    { label: 'Semana', value: String(progress.week) },
  ];

  const handleLogWeight = async (kg: number) => {
    mutate((prev) =>
      prev
        ? {
            ...prev,
            profile: { ...prev.profile, weight_kg: kg },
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

  const tabs: { id: Tab; label: string; Icon: typeof Activity }[] = [
    { id: 'cuerpo', label: 'Cuerpo', Icon: Flame },
    { id: 'fuerza', label: 'Fuerza', Icon: Activity },
    { id: 'ritmo', label: 'Peso y ritmo', Icon: Scale },
  ];

  return (
    <main className="space-y-4 animate-fade-up">
      {progress.nutrition.performanceAlert && (
        <p role="status" className="rounded-xl p-3 text-sm text-[var(--gold)] bg-[var(--gold-bg)]">
          {progress.nutrition.performanceAlert}
        </p>
      )}
      <header className="space-y-3">
        <div>
          <p className="text-xs text-[var(--muted)]">Resumen y proyección</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text)]">
            {COPY.nav.progreso}
          </h1>
        </div>

        {/* Sub-vistas para cero saturación */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1">
          {tabs.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-text)] shadow-xs'
                    : 'text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <section className="grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <Card key={s.label} className="p-3 text-center">
            <p className="text-base font-semibold tabular-nums text-[var(--text)]">{s.value}</p>
            <p className="text-[10px] text-[var(--muted)]">{s.label}</p>
          </Card>
        ))}
      </section>

      <ProgressBrief progress={progress}/>

      {tab === 'cuerpo' && (
        <div className="space-y-4 animate-fade-up">
          <Card className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">{COPY.progress.body}</h2>
            <button
              type="button"
              className="min-h-10 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text-soft)] transition-colors hover:border-[var(--accent-border)] cursor-pointer"
              onClick={() => setEditingProfile(true)}
            >
              {progress.profile.weight_kg} kg ·{' '}
              {progress.profile.height_cm === null ? 'Añadir altura' : progress.profile.height_cm + ' cm'} ·{' '}
              <span className="font-semibold text-[var(--accent)]">Editar</span>
            </button>
            <BottomSheet open={editingProfile} onClose={() => setEditingProfile(false)} title="Mis medidas">
              <ProfileEditor
                profile={progress.profile}
                onSaved={(profile) => {
                  mutate((prev) => (prev ? { ...prev, profile } : null));
                  setEditingProfile(false);
                  setNotice('Medidas guardadas.');
                }}
              />
            </BottomSheet>
            <BodyMapSVG
              homeZones={progress.homeZones}
              volume={progress.volume}
              sex={sex}
              strength={progress.strength}
              weightKg={progress.profile.weight_kg}
              heightCm={progress.profile.height_cm}
            />
            <p className="text-[11px] text-[var(--muted)]">
              {progress.homeZones
                ? 'Toca una zona para ver qué hiciste. La meta cuenta las series obligatorias. Las actividades opcionales también se muestran.'
                : 'Silueta ilustrativa según tus medidas y actividad. Los colores muestran las series de esta semana.'}
            </p>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text)]">{COPY.progress.streak}</h2>
            <StreakCalendar streak={progress.streak} />
          </Card>
        </div>
      )}

      {tab === 'fuerza' && (
        <div className="space-y-4 animate-fade-up">
          {progress.cardio && (
            <details className="rounded-xl bg-[var(--surface)] p-3 text-xs text-[var(--text-soft)]">
              <summary className="cursor-pointer">
                Recuperación · {progress.cardio.name} · {progress.cardio.date}
              </summary>
              <p className="mt-2">Al terminar · {progress.cardio.latest.end} latidos/min</p>
              <p>
                {([30, 60, 90] as const)
                  .map((sec) => {
                    const bpm = progress.cardio!.latest[('s' + sec) as 's30' | 's60' | 's90'];
                    return bpm ? sec + ' s · ' + bpm + ' latidos/min' : null;
                  })
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p>
                {progress.cardio.baseline === undefined
                  ? 'Aún estamos reuniendo días comparables.'
                  : 'Cambio habitual en un minuto · ' +
                    progress.cardio.baseline +
                    ' latidos/min (variación de referencia ±' +
                    progress.cardio.margin +
                    ').'}
              </p>
              {progress.cardio.slower && (
                <p>
                  El pulso bajó más despacio en dos días comparables. Revisa tu descanso y el ajuste del
                  sensor.
                </p>
              )}
              {progress.cardio.rest && (
                <p>
                  Descanso habitual estimado · {progress.cardio.rest.seconds} ± {progress.cardio.rest.margin}{' '}
                  s.
                </p>
              )}
              <p>Comparamos cargas y repeticiones similares. El pulso no cambia tus pesos.</p>
            </details>
          )}
          {progress.fatigue?.map((signal) => (
            <Card key={signal.date + signal.day} state="fire" className="space-y-1.5 text-xs leading-5">
              <h2 className="text-sm font-semibold text-[var(--gold)]">
                Posible fatiga al final · {dayLabelFor(signal.date, signal.day)}
              </h2>
              <p className="text-[var(--text-soft)]">
                En las dos últimas sesiones comparables, la fuerza estimada de los dos ejercicios finales bajó
                más del 5 % ({signal.previous} % y {signal.late} %).
              </p>
              <p className="text-[var(--muted)]">
                Última sesión · {signal.date} · Los dos primeros variaron {signal.early} %. Revisa el descanso
                o considera dividir el turno.
              </p>
            </Card>
          ))}

          {currentSeries ? (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text)]">{COPY.progress.strength}</h2>
                {progress.strength.length > 1 && (
                  <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 whitespace-nowrap">
                    {progress.strength.map((st, i) => (
                      <button
                        key={st.ex_id}
                        title={st.name}
                        aria-label={st.name}
                        aria-pressed={i === selectedEx}
                        type="button"
                        onClick={() => {
                          setSelectedEx(i);
                          setHistoryOpen(false);
                        }}
                        className={`min-h-[36px] shrink-0 rounded-full px-3 py-1 text-[11px] font-medium border cursor-pointer transition-colors ${
                          i === selectedEx
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                        }`}
                      >
                        {shortChip(st.name)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <StrengthChart key={currentSeries.ex_id} series={currentSeries} />

              <StrengthBrief key={currentSeries.ex_id} series={currentSeries}/>
              {analysis && (
                <div className="space-y-1 rounded-xl bg-[var(--surface)] p-3 text-xs leading-5 text-[var(--muted)]">
                  <SmartDisclosure
                    title="Cómo calculamos tu pronóstico"
                    trigger={
                      <span className="inline-flex gap-2 text-[var(--text)]">
                        {analysis.mae === null
                          ? 'Aún faltan registros para estimar tu progreso'
                          : 'Pronóstico con ' +
                            analysis.count +
                            ' registros · confianza ' +
                            analysis.confidence.toLowerCase()}{' '}
                        <span className="text-[var(--accent)]">ⓘ</span>
                      </span>
                    }
                    simple={() => (
                      <p>
                        {analysis.mae === null
                          ? 'Necesitamos al menos cuatro días con registros del mismo ejercicio.'
                          : 'Al comparar pronósticos anteriores con tus resultados, la diferencia media fue de ' +
                            analysis.mae +
                            ' kg. Es una referencia, no una garantía.'}
                      </p>
                    )}
                    tech={() => (
                      <p>
                        {analysis.trend
                          ? 'Usamos la tendencia porque dio menos error en tu historial.'
                          : 'Usamos tu última marca como referencia.'}
                        {analysis.bias != null && (
                          <> En {analysis.comparisons} comparaciones históricas, el pronóstico de fuerza máxima
                          estimada quedó {analysis.bias === 0 ? 'en promedio sin desvío neto' :
                            Math.abs(analysis.bias).toLocaleString('es-CO') + ' kg en promedio por ' +
                            (analysis.bias > 0 ? 'encima' : 'debajo')} de lo observado.</>
                        )}
                      </p>
                    )}
                  />
                  {analysis.stable && analysis.count >= 4 && (
                    <p>Tu fuerza se mantuvo estable durante los últimos cuatro registros.</p>
                  )}
                  {!analysis.stable &&
                    !analysis.declining &&
                    analysis.trend &&
                    currentSeries.slope_week > 0 && <p>La tendencia de este ejercicio va en subida.</p>}
                  {analysis.declining && (
                    <p className="text-[var(--gold)]">
                      Tu tendencia reciente va a la baja. Revisa descanso, técnica y contexto de esas sesiones.
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl bg-[var(--surface)] px-3 py-2.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <span>Historial de fuerza estimada · {shortChip(currentSeries.name)}</span>
                {historyOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {historyOpen && (
                <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3 text-xs tabular-nums">
                  {currentSeries.points
                    .slice()
                    .reverse()
                    .map((p, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between py-0.5 text-[var(--text-soft)]"
                      >
                        <span>{p.date}</span>
                        <span className="font-semibold text-[var(--accent)]">{p.e1rm} kg</span>
                      </div>
                    ))}
                </div>
              )}
            </Card>
          ) : (
            <Card className="py-8 text-center text-xs text-[var(--muted)]">
              Registra tus primeras sesiones para ver tu curva de fuerza proyectada.
            </Card>
          )}
        </div>
      )}

      {tab === 'ritmo' && (
        <div className="space-y-4 animate-fade-up">
          <NutritionCard
            lastKg={progress.profile.weight_kg}
            nutrition={progress.nutrition}
            onLogWeight={(kg) => void handleLogWeight(kg)}
          />

          {insight && (
            <Card className="space-y-2.5 text-sm">
              <h2 className="font-semibold text-[var(--text)]">Tu ritmo de entrenamiento</h2>
              {insight.adherence !== null && (
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface)] px-3 py-2 text-xs">
                  <span className="text-[var(--muted)]">Constancia acumulada</span>
                  <span className="font-semibold text-[var(--accent)]">{insight.adherence} %</span>
                </div>
              )}
              {insight.shifts
                .filter((t) => t.sessions)
                .map((t) => (
                  <div
                    key={t.turn}
                    className="flex items-center justify-between rounded-xl bg-[var(--surface)] px-3 py-2 text-xs"
                  >
                    <span className="text-[var(--text-soft)]">Turno {t.turn}</span>
                    <span className="text-[var(--muted)]">
                      {t.sessions} sesiones · <strong className="text-[var(--gold)]">{t.fire} On Fire</strong>
                    </span>
                  </div>
                ))}
              {insight.recent > 0 && (
                <p className="text-xs text-[var(--muted)]">
                  Cansancio en {insight.tired} de tus últimas {insight.recent} sesiones.
                </p>
              )}
              {insight.interval !== null && (
                <p className="text-xs text-[var(--muted)]">
                  Entre series del mismo ejercicio pasan normalmente{' '}
                  <strong className="text-[var(--text)]">{insight.interval} s</strong> (incluye ejecución y
                  descanso).
                </p>
              )}
            </Card>
          )}
        </div>
      )}

      {notice && (
        <p className="text-center text-xs text-[var(--accent)]" role="status">
          {notice}
        </p>
      )}
    </main>
  );
}
