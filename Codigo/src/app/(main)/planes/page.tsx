'use client';
import {HomeEntry} from '@/ui/features/HomeEntry';
import { ChevronDown, ChevronUp, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { COPY } from '@/config/copy';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import type { PlanCardDTO, PlanGoal } from '@/types/contracts';
import { UI_EVENTS, useAccount } from '@/ui/Account';
import { CalibrateSheet } from '@/ui/features/CalibrateSheet';
import { ExcelImporter } from '@/ui/features/ExcelImporter';
import { GoalPickerSheet } from '@/ui/features/GoalPickerSheet';
import { PlanCard } from '@/ui/features/PlanCard';
import { Week } from '@/ui/features/Week';
import { clearAccountCache, useApi } from '@/ui/hooks/useApi';
import { useConfirm } from '@/ui/primitives/ConfirmSheet';
import { Button } from '@/ui/primitives/Button';
import { Skeleton } from '@/ui/primitives/Skeleton';



export default function PlanesPage() {
  const ask = useConfirm();

  const { admin } = useAccount();
  const { data, loading, error, refetch: loadPlans } = useApi<PlanCardDTO[]>('/api/plans');
  const plans = data ?? [];
  const [activating, setActivating] = useState<string | null>(null);
  const [pickGoalFor, setPickGoalFor] = useState<PlanCardDTO | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const onGoal = () => void loadPlans();
    window.addEventListener(UI_EVENTS.goalUpdated, onGoal);
    return () => window.removeEventListener(UI_EVENTS.goalUpdated, onGoal);
  }, [loadPlans]);

  const visible = plans.filter((p) => !p.archived || p.active);
  const active = visible.find(p => p.active);
  const otherPlans = visible.filter(p => !p.active);
  const archived = plans.filter((p) => p.archived && !p.active);

  async function archive(p: PlanCardDTO) {
    if (
      !p.archived &&
      !(await ask({
        title: '¿Archivar esta versión?',
        message: p.title + ' · Quienes ya la estén usando podrán terminarla.',
        accept: 'Archivar',
      }))
    )
      return;
    const res = await api('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'archive', plan_id: p.id, archived: !p.archived }),
    });
    setMsg(res.ok ? (p.archived ? 'Versión restaurada.' : 'Versión archivada.') : res.error.message);
    if (res.ok) await loadPlans();
  }

  const manage = (p: PlanCardDTO) =>
    admin && (
      <button
        type="button"
        className="mt-1 min-h-9 px-2 text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
        onClick={() => void archive(p)}
      >
        {p.archived ? 'Restaurar versión' : 'Archivar versión'}
      </button>
    );

  const requestActivate = (planId: string) => {
    if (pendingCount()) {
      setMsg('Sincroniza primero tus series en Hoy.');
      return;
    }
    const found = plans.find((p) => p.id === planId);
    if (found) setPickGoalFor(found);
  };

  const confirmActivate = async (goal: PlanGoal) => {
    if (!pickGoalFor) return;
    const planId = pickGoalFor.id;
    if (activating) return;
    if (plans.some(p => p.active || p.finished) && !(await ask({
      title: '¿Empezar ' + pickGoalFor.title + ' en la semana 1?',
      message: 'Se cierra el ciclo anterior. Conservas tu historial, tu fuerza y los ajustes manuales del programa elegido. Se reinician la agenda, los cambios de ejercicio, las pausas, la descarga y la racha del ciclo. Si tienes una sesión abierta, cancela y termínala primero.',
      accept: 'Sí, empezar de nuevo',
    }))) return;
    if (pendingCount()) {
      setPickGoalFor(null);
      setMsg('Sincroniza primero tus series en Hoy.');
      return;
    }
    setActivating(planId);
    setMsg('');
    try {
      const result = await api('/api/plans', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'select', plan_id: planId, goal }),
      });
      if (!result.ok) {
        setMsg(result.error.message);
        return;
      }
      clearAccountCache();
      setExpanded(false);
      setPickGoalFor(null);
      window.dispatchEvent(new Event("gym:plan-selected"));
      setMsg('Plan activado con tu objetivo. Se conserva tu memoria global de fuerza.');
      await loadPlans();
    } finally {
      setActivating(null);
    }
  };

  const handleCalibrate = async (payload: { ex_id: string; kg: number; reps: number; rir?: number }) => {
    if (pendingCount()) {
      return 'Sincroniza tus pendientes antes de calibrar.';
    }
    const res = await api<{ e1rm: number }>('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'calibrate', ...payload }),
    });
    if (res.ok) {
      clearAccountCache();
      setMsg('Marca calibrada · ' + res.data.e1rm + ' kg de fuerza estimada.');
      return null;
    }
    return res.error.message;
  };

  return (
    <main className="space-y-4 animate-fade-up">
      {error && <p role="alert">{error}</p>}
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-[var(--muted)]">Banco común</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text)]">
            {COPY.nav.planes}
          </h1>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setCalOpen(true)}>
          <Sliders size={14} />
          {COPY.plans.calibrate}
        </Button>
      </header>

      {msg && (
        <p className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
          {msg}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <section className="space-y-3">
          {!visible.length && <p className="text-sm text-[var(--muted)]">Aún no hay planes publicados.</p>}
          {active && <PlanCard plan={active} onActivate={requestActivate} footer={manage(active)} />}
          {otherPlans.length > 0 && (
            <button
              type="button"
              className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-left text-sm font-medium text-[var(--accent)]"
              aria-expanded={expanded}
              aria-controls="opciones-plan"
              onClick={() => setExpanded(v => !v)}
            >
              <span>{expanded ? 'Recoger lista de planes' : 'Expandir para seleccionar plan'} · {otherPlans.length}</span>
              {expanded ? <ChevronUp aria-hidden size={17} /> : <ChevronDown aria-hidden size={17} />}
            </button>
          )}
          <div id="opciones-plan" hidden={!expanded} className="space-y-3">
            {expanded && otherPlans.map((p) => (
              <PlanCard
                key={p.id}
                plan={p}
                loading={activating === p.id}
                onActivate={requestActivate}
                footer={manage(p)}
              />
            ))}
          </div>
        </section>
      )}

      <Week key={active?.id} planId={active?.id} />

      <HomeEntry/>

      {admin && archived.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 text-sm">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-medium text-[var(--muted)] cursor-pointer"
          >
            <span>Versiones archivadas ({archived.length})</span>
            {showArchived ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showArchived && (
            <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2">
              {archived.map((p) => (
                <div className="flex items-center justify-between text-xs" key={p.id}>
                  <span className="truncate text-[var(--text-soft)]">{p.title}</span>
                  {manage(p)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {admin && (
        <div id="importar">
          <ExcelImporter onImported={loadPlans} />
        </div>
      )}

      <GoalPickerSheet
        open={Boolean(pickGoalFor)}
        planTitle={pickGoalFor?.title ?? ''}
        isReset={plans.some((p) => p.active)}
        loading={Boolean(activating)}
        onClose={() => setPickGoalFor(null)}
        onConfirm={(g) => void confirmActivate(g)}
      />

      {calOpen && <CalibrateSheet open={calOpen} onClose={() => setCalOpen(false)} onCalibrate={handleCalibrate} />}
    </main>
  );
}
