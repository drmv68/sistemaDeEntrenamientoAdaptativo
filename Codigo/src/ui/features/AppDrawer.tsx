'use client';
import {
  Bell,
  CalendarPlus,
  Download,
  Flame,
  LogOut,
  MapPin,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GOAL_PROFILES, YUYU_ACCOUNT_ID } from '@/config/constants';
import { COPY } from '@/config/copy';
import { api } from '@/lib/apiClient';
import { downloadWeekIcs, loadCalendar, syncWeek } from '@/lib/googleCalendar';
import { clearGeoPref, readGeoPref, requestLocationGreeting, type GeoPref } from '@/lib/greeting';
import { restAlertsEnabled, setRestAlerts } from '@/lib/restAlerts';
import type { PlanCardDTO, PlanGoal } from '@/types/contracts';
import { logoutAccount, UI_EVENTS, useAccount } from '@/ui/Account';
import { AdminHash } from '@/ui/features/AdminHash';
import { RampGuide } from '@/ui/features/RampGuide';
import type { Turn } from '@/ui/features/Week';
import { clearAccountCache, useApi } from '@/ui/hooks/useApi';
import { Button } from '@/ui/primitives/Button';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';

type AgendaDay = { date: string; turns: Turn[] };

const GOALS: PlanGoal[] = ['muscle', 'cut', 'strength', 'balance'];

export function AppDrawer() {
  const { id, rawId, name, sex, admin, drawerOpen, setDrawerOpen, keepScreen, toggleKeepScreen, screenHint } =
    useAccount();
  const timer = useRestTimer();
  const [restAlerts, setRestAlertsState] = useState(false);
  const [geo, setGeo] = useState<GeoPref>({ enabled: false });
  const { data: plans, mutate: updatePlans } = useApi<PlanCardDTO[]>(drawerOpen ? '/api/plans' : null, {
    staleTimeMs: 60_000,
  });
  const active = plans?.find((p) => p.active);
  const hasActivePlan = Boolean(active);
  const activeGoal = active?.goal ?? 'muscle';
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [calBusy, setCalBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      setRestAlertsState(restAlertsEnabled());
      setGeo(readGeoPref(id));
      setMsg('');
    }, 0);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen, id, setDrawerOpen]);

  if (!drawerOpen || typeof document === 'undefined') return null;

  const isYuyu = rawId === YUYU_ACCOUNT_ID;

  async function handleGoalChange(nextGoal: PlanGoal) {
    if (savingGoal || nextGoal === activeGoal) return;
    setSavingGoal(true);
    setMsg('');
    try {
      const res = await api<{ goal: PlanGoal }>('/api/plans', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'goal', goal: nextGoal }),
      });
      if (res.ok) {
        setGoalOpen(false);
        clearAccountCache();
        updatePlans((prev) => prev?.map((p) => (p.active ? { ...p, goal: nextGoal } : p)) ?? null);
        window.dispatchEvent(new CustomEvent(UI_EVENTS.goalUpdated, { detail: nextGoal }));
        setMsg(
          `Objetivo cambiado a "${GOAL_PROFILES[nextGoal].label}". Tu semana y progreso se conservan intactos.`,
        );
      } else {
        setMsg(res.error.message);
      }
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleCalendarReminder(mode: 'ics' | 'google') {
    setCalBusy(true);
    setMsg('');
    try {
      const res = await api<AgendaDay[]>('/api/plans?agenda');
      if (!res.ok) {
        setMsg(res.error.message);
        return;
      }
      if (mode === 'ics') {
        const ok = downloadWeekIcs(res.data, rawId);
        setMsg(
          ok
            ? 'Calendario descargado con aviso 15 min antes. Ábrelo para añadirlo a Google Calendar.'
            : 'No tienes sesiones programadas esta semana.',
        );
      } else {
        await loadCalendar();
        await syncWeek(res.data);
        setMsg('Semana sincronizada en Google Calendar con aviso 15 min antes.');
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo generar el recordatorio.');
    } finally {
      setCalBusy(false);
    }
  }

  async function toggleRestNotif() {
    try {
      await setRestAlerts(!restAlerts);
      const next = restAlertsEnabled();
      setRestAlertsState(next);
      setMsg(next ? 'Avisos al terminar el descanso activados.' : 'Avisos de descanso desactivados.');
    } catch {
      setMsg('Revisa el permiso de notificaciones en tu navegador.');
    }
  }

  async function toggleGeo() {
    if (geo.enabled) {
      clearGeoPref(id);
      setGeo({ enabled: false });
      setMsg('Saludo restablecido a hora de Bogotá.');
    } else {
      const next = await requestLocationGreeting(id);
      setGeo(next);
      setMsg(
        next.enabled
          ? `Saludo adaptado a tu ubicación (${next.label}).`
          : 'No se pudo leer tu ubicación; seguimos con Bogotá.',
      );
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className="absolute inset-0 bg-black/50 backdrop-blur-[3px]"
      />

      <aside
        role="dialog"
        aria-label="Menú personal y herramientas"
        style={{ boxShadow: 'var(--shadow-float)' }}
        className="animate-drawer relative z-10 flex h-full w-[88vw] max-w-sm flex-col border-l border-[var(--border-hi)] bg-[var(--bg)] text-[var(--text)]"
      >
        {/* Cabecera del Slidebar */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-[var(--muted)]">{COPY.drawer.title}</p>
            <h2 className="font-display truncate text-lg font-semibold text-[var(--text)]">{name}</h2>
            {isYuyu && (
              <span className="yuyu-pill mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium">
                <Sparkles size={11} className="text-[#DB2777]" />
                Pelinegra hermosa
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setDrawerOpen(false)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {msg && (
            <p
              role="status"
              className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
            >
              {msg}
            </p>
          )}
          {screenHint && <p className="text-xs text-[var(--muted)]">{screenHint}</p>}

          {/* 1. Perfil y Objetivo editable sin reiniciar semana */}
          <section className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target size={15} className="text-[var(--accent)]" />
                <span className="text-xs font-semibold">{COPY.drawer.goal}</span>
              </div>
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                {sex === 'F' ? 'Perfil Femenino' : 'Perfil Masculino'}
              </span>
            </div>

            {hasActivePlan ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface)] px-3 py-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--text)]">
                      {GOAL_PROFILES[activeGoal].label}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">{GOAL_PROFILES[activeGoal].short}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGoalOpen((v) => !v)}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {goalOpen ? 'Cancelar cambio' : 'Cambiar objetivo (sin reiniciar tu semana)'}
                </button>
                {goalOpen && (
                  <div className="space-y-1.5 pt-1">
                    {GOALS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        disabled={savingGoal}
                        onClick={() => void handleGoalChange(g)}
                        className={`w-full rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                          activeGoal === g
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hi)]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--text)]">{GOAL_PROFILES[g].label}</p>
                        <p className="text-[11px] text-[var(--muted)]">{GOAL_PROFILES[g].short}</p>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-[var(--muted)]">
                Elige un plan en{' '}
                <Link
                  href="/planes"
                  onClick={() => setDrawerOpen(false)}
                  className="text-[var(--accent)] underline"
                >
                  Planes
                </Link>{' '}
                para definir tu objetivo.
              </p>
            )}

            <button
              type="button"
              onClick={() => void toggleGeo()}
              className="flex w-full items-center justify-between rounded-xl bg-[var(--surface)] px-3 py-2.5 text-xs text-[var(--text)] cursor-pointer hover:bg-[var(--surface-hi)]"
            >
              <span className="flex items-center gap-2">
                <MapPin size={14} className="text-[var(--muted)]" />
                Saludo por ubicación ({geo.enabled ? geo.label : 'Bogotá'})
              </span>
              <span className="text-[11px] font-medium text-[var(--accent)]">
                {geo.enabled ? 'Activa' : 'Activar'}
              </span>
            </button>
          </section>

          {/* 2. Herramientas rápidas de entrenamiento */}
          <section className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              <SlidersHorizontal size={12} /> {COPY.drawer.tools}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={keepScreen}
                onClick={toggleKeepScreen}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  keepScreen
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--text)]'
                }`}
              >
                <Smartphone size={14} />
                Pantalla activa
              </button>
              <button
                type="button"
                aria-pressed={timer.sound}
                onClick={timer.toggleSound}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  timer.sound
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted)]'
                }`}
              >
                {timer.sound ? <Volume2 size={14} /> : <VolumeX size={14} />}
                Sonido descanso
              </button>
            </div>

            <button
              type="button"
              onClick={() => void toggleRestNotif()}
              className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs text-[var(--text)] cursor-pointer hover:bg-[var(--surface)]"
            >
              <span className="flex items-center gap-2">
                <Bell size={14} className="text-[var(--muted)]" />
                Notificación al acabar descanso
              </span>
              <span className="text-[11px] font-medium text-[var(--accent)]">
                {restAlerts ? 'Activa' : 'Opcional'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                window.dispatchEvent(new CustomEvent(UI_EVENTS.openWarmup));
              }}
              className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs text-[var(--text)] cursor-pointer hover:bg-[var(--surface)]"
            >
              <span className="flex items-center gap-2">
                <Flame size={14} className="text-[var(--fire)]" />
                {COPY.drawer.warmup}
              </span>
              <span className="text-[11px] text-[var(--muted)]">Abrir</span>
            </button>
          </section>

          {/* 3. Recordatorios 15 min antes vía Google Calendar */}
          <section className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5">
            <div className="flex items-center gap-2">
              <CalendarPlus size={15} className="text-[var(--secondary)]" />
              <span className="text-xs font-semibold">{COPY.drawer.calendar}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--muted)]">
              Agrega tus sesiones de esta semana a Google Calendar con alarma automática 15 minutos antes, sin
              gastar batería ni dejar la app abierta.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="soft"
                full
                loading={calBusy}
                onClick={() => void handleCalendarReminder('ics')}
              >
                Descargar agenda (.ics · 15 min)
              </Button>
              {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && (
                <Button
                  size="sm"
                  variant="ghost"
                  full
                  loading={calBusy}
                  onClick={() => void handleCalendarReminder('google')}
                >
                  Sincronizar directo con Google
                </Button>
              )}
            </div>
          </section>

          {/* 4. Guía sutil de aproximación (40 / 60 / 80 %) */}
          <RampGuide />

          {/* 5. Exportar historial */}
          <a
            href="/api/progress?export=1"
            download
            className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface)]"
          >
            <span className="flex items-center gap-2">
              <Download size={14} className="text-[var(--accent)]" />
              Descargar historial completo (CSV)
            </span>
            <span className="text-[11px] text-[var(--muted)]">.csv</span>
          </a>

          {/* 6. Solo Administración */}
          {admin && (
            <section className="space-y-2.5 pt-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                <Shield size={12} /> {COPY.drawer.admin}
              </p>
              <AdminHash />
              <Link
                href="/planes#importar"
                onClick={() => setDrawerOpen(false)}
                className="flex w-full min-h-[42px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)]"
              >
                <span>Importar plan Excel o ver archivados</span>
                <span className="text-[var(--accent)]">Ir →</span>
              </Link>
            </section>
          )}
        </div>

        {/* Pie del Slidebar: Cerrar sesión */}
        <div className="border-t border-[var(--border)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Button
            variant="danger"
            full
            size="sm"
            onClick={async () => {
              const err = await logoutAccount(id);
              if (err) setMsg(err);
            }}
          >
            <LogOut size={15} />
            {COPY.drawer.logout}
          </Button>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
