'use client';
import {
  Bell,
  BookOpen,
  Dumbbell,
  Palette,
  Download,
  Flame,
  LogOut,
  MapPin,
  Shield,
  SlidersHorizontal,
  ChevronDown,
  UserRound,
  Smartphone,
  Sparkles,
  Target,
  Volume2,
  VolumeX,
  Watch,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { DrawerProfile } from './ProfileEditor';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GOAL_PROFILES, YUYU_ACCOUNT_ID } from '@/config/constants';
import { COPY } from '@/config/copy';
import { pendingCount } from '@/lib/offlineQueue';
import { api } from '@/lib/apiClient';
import { clearGeoPref, readGeoPref, requestLocationGreeting, type GeoPref } from '@/lib/greeting';
import { restAlertsEnabled, setRestAlerts } from '@/lib/restAlerts';
import type { PlanCardDTO, PlanGoal } from '@/types/contracts';
import { logoutAccount, UI_EVENTS, useAccount } from '@/ui/Account';
import { AdminHash } from '@/ui/features/AdminHash';
import dynamic from 'next/dynamic';
const ReminderPanel = dynamic(() => import('./ReminderPanel'));
const CalibrationView = dynamic(() => import('./CalibrateSheet').then((m) => m.CalibrationView));
import { clearAccountCache, useApi } from '@/ui/hooks/useApi';
import { useConfirm } from '@/ui/primitives/ConfirmSheet';
import { Button } from '@/ui/primitives/Button';
import { useRestTimer } from '@/ui/visuals/DynamicTimerPill';

const GOALS: PlanGoal[] = ['muscle', 'cut', 'strength', 'balance'];

function Section({
  title,
  badge,
  icon: Icon,
  active,
  toggle,
  children,
}: {
  title: string;
  badge?: string;
  icon: typeof Target;
  active: boolean;
  toggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)]">
      <button
        type="button"
        aria-expanded={active}
        onClick={toggle}
        className="flex w-full items-center gap-3 rounded-2xl px-3.5 py-4 text-left transition-colors hover:bg-[var(--card-hi)] cursor-pointer"
      >
        <Icon size={17} className="shrink-0 text-[var(--accent)]" />
        <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">
          {title}
          {badge && (
            <span className="mt-1 block w-fit rounded-full bg-[var(--secondary-soft)] px-2 py-0.5 text-[11px] text-[var(--secondary)]">
              {badge}
            </span>
          )}
        </span>
        <ChevronDown
          size={16}
          className={'shrink-0 text-[var(--muted)] transition-transform ' + (active ? 'rotate-180' : '')}
        />
      </button>
      <div
        inert={!active}
        className={
          'grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none ' +
          (active ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')
        }
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 px-3 pb-3">{children}</div>
        </div>
      </div>
    </section>
  );
}
export function AppDrawer() {
  const { drawerOpen } = useAccount();
  return drawerOpen ? <OpenDrawer /> : null;
}
function OpenDrawer() {
  const [calibrating, setCalibrating] = useState(false);
  const [section, setSection] = useState('');
  const row = (key: string) => ({
    active: section === key,
    toggle: () => setSection(section === key ? '' : key),
  });
  const router = useRouter();
  const pathname = usePathname();
  const {
    tone,
    changeTone,
    id,
    rawId,
    name,
    sex,
    admin,
    drawerOpen,
    setDrawerOpen,
    keepScreen,
    toggleKeepScreen,
    screenHint,
  } = useAccount();
  const ask = useConfirm();
  const timer = useRestTimer();
  const [restAlerts, setRestAlertsState] = useState(restAlertsEnabled);
  const [geo, setGeo] = useState<GeoPref>(() => readGeoPref(id));
  const { data: plans, mutate: updatePlans } = useApi<PlanCardDTO[]>(drawerOpen ? '/api/plans' : null, {
    staleTimeMs: 60_000,
  });
  const active = plans?.find((p) => p.active);

  const activeGoal = active?.goal ?? 'muscle';
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && calibrating) return history.back();
      if (e.key === 'Escape' && !calibrating && !document.querySelector('[data-sheet],[data-popover]'))
        setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen, id, setDrawerOpen, calibrating]);

  useEffect(() => {
    const back = () => setCalibrating(location.hash === '#calibrar' && history.state?.gymCalibration === true);
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  if (!drawerOpen || typeof document === 'undefined') return null;

  const isYuyu = rawId === YUYU_ACCOUNT_ID;

  async function handleGoalChange(nextGoal: PlanGoal) {
    if (savingGoal || nextGoal === activeGoal) return;
    if (pendingCount()) {
      setMsg('Sincroniza los registros pendientes en Hoy antes de cambiar el objetivo.');
      return;
    }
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
    window.dispatchEvent(new Event(UI_EVENTS.geoUpdated));
  }

  return createPortal(
    <div data-sex={sex} className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className="absolute inset-0 bg-black/50 backdrop-blur-[3px]"
      />

      <aside
        inert={calibrating}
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
            <p className="text-xs text-[var(--muted)]">Hora de {geo.enabled ? geo.label : 'Bogotá'}</p>
            {isYuyu && (
              <span className="yuyu-pill mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium">
                <Sparkles size={11} className="text-[var(--accent)]" />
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
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
          {msg && (
            <p
              role="status"
              className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]"
            >
              {msg}
            </p>
          )}
          {screenHint && <p className="text-xs text-[var(--muted)]">{screenHint}</p>}

          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              window.dispatchEvent(new Event('gym:guide'));
            }}
            className="flex w-full min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-[var(--accent)] hover:bg-[var(--surface)]"
          >
            <BookOpen size={17} aria-hidden /> Cómo entrenar
            <span className="ml-auto text-xs text-[var(--muted)]">Guía rápida →</span>
          </button>

          <Section {...row('profile')} title="Perfil · Mis datos" icon={UserRound}>
            {section === 'profile' && <DrawerProfile />}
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
          </Section>
          {plans && !active?.bodyweight && (
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-[13px] font-semibold"
              onClick={() => {
                window.history.pushState({ gymCalibration: true }, '', '#calibrar');
                setCalibrating(true);
              }}
            >
              <Dumbbell size={17} className="text-[var(--accent)]" />
              Calibrar fuerza
              <span aria-hidden className="ml-auto text-[var(--muted)]">
                →
              </span>
            </button>
          )}
          {active && !active.finished && (
            <Section {...row('reminders')} title="Recordatorios" icon={Bell}>
              {section === 'reminders' && <ReminderPanel key={active.id} planId={active.id} />}
            </Section>
          )}
          {active && !active.bodyweight && (
            <Section
              {...row('goal')}
              title="Objetivo del plan"
              icon={Target}
              badge={active ? GOAL_PROFILES[activeGoal].label : undefined}
            >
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
            </Section>
          )}
          <Section {...row('tone')} title="Tono de la aplicación" icon={Palette}>
            <div className="flex gap-1 rounded-xl bg-[var(--surface)] p-1">
              {(
                [
                  ['dark', 'Oscuro'],
                  ['light', 'Claro'],
                  ['auto', 'Automático'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tone === value}
                  className="min-h-11 flex-1 rounded-lg px-1 text-xs text-[var(--muted)] aria-pressed:bg-[var(--card)] aria-pressed:font-semibold aria-pressed:text-[var(--accent)]"
                  onClick={() =>
                    setMsg(changeTone(value) ? '' : 'El tono solo se conservará mientras uses la app.')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--muted)]">
              Automático · Claro desde las 6:01 a. m. y oscuro desde las 6 p. m. (
              {geo.enabled ? geo.label : 'Bogotá'}).
            </p>
          </Section>
          <Section {...row('tools')} title="Pantalla y avisos de descanso" icon={SlidersHorizontal}>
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
          </Section>
          {active && !active.bodyweight && !active.finished && (
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                if (pathname === '/hoy') window.dispatchEvent(new CustomEvent(UI_EVENTS.openWarmup));
                else router.push('/hoy#calentamiento');
              }}
              className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs text-[var(--text)] cursor-pointer hover:bg-[var(--surface)]"
            >
              <span className="flex items-center gap-2">
                <Flame size={14} className="text-[var(--fire)]" />
                {COPY.drawer.warmup}
              </span>
              <span className="text-[11px] text-[var(--muted)]">Abrir</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              router.push('/reloj');
            }}
            className="flex w-full min-h-[44px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 text-xs text-[var(--text)] cursor-pointer hover:bg-[var(--surface)]"
          >
            <span className="flex items-center gap-2">
              <Watch size={14} className="text-[var(--accent)]" />
              Mi reloj
            </span>
            <span className="text-[11px] text-[var(--muted)]">Abrir</span>
          </button>

          {admin && (
            <Section {...row('admin')} title="Administración" icon={Shield}>
              {section === 'admin' && <AdminHash />}
              <Link
                href="/planes#importar"
                onClick={() => setDrawerOpen(false)}
                className="flex w-full min-h-[42px] items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)]"
              >
                <span>Importar plan Excel o ver archivados</span>
                <span className="text-[var(--accent)]">Ir →</span>
              </Link>
            </Section>
          )}
        </div>
        {/* Pie del Slidebar: Cerrar sesión */}
        <div className="border-t border-[var(--border)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Button
            variant="danger"
            full
            size="sm"
            onClick={async () => {
              const err = await logoutAccount(id, ask);
              if (err) setMsg(err);
            }}
          >
            <LogOut size={15} />
            {COPY.drawer.logout}
          </Button>
        </div>
      </aside>
      {calibrating && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Calibrar fuerza"
          className="absolute inset-0 z-20 overflow-y-auto bg-[var(--bg)] text-[var(--text)]"
        >
          <div className="mx-auto max-w-md space-y-4 p-4 pb-24">
            <button
              autoFocus
              className="min-h-11 text-sm text-[var(--accent)]"
              type="button"
              onClick={() => history.back()}
            >
              ← Volver
            </button>
            <CalibrationView />
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
