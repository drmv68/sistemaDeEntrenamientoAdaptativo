'use client';
import { api } from '@/lib/apiClient';
import { clearAccountCache } from '@/ui/hooks/useApi';
import { AdminHash } from '@/ui/features/AdminHash';
import { Week } from '@/ui/features/Week';
import { pendingCount } from '@/lib/offlineQueue';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/ui/Account';
import { COPY } from '@/config/copy';
import type { PlanCardDTO } from '@/types/contracts';
import { CalibrateSheet } from '@/ui/features/CalibrateSheet';
import { ExcelImporter } from '@/ui/features/ExcelImporter';
import { PlanCard } from '@/ui/features/PlanCard';
import { Button } from '@/ui/primitives/Button';
import { Skeleton } from '@/ui/primitives/Skeleton';

export default function PlanesPage() {
  const { admin } = useAccount();
  const [plans, setPlans] = useState<PlanCardDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState<string | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [msg, setMsg] = useState('');

  const loadPlans = useCallback(async () => {
    try {
      const res = await api<PlanCardDTO[]>('/api/plans');
      if (res.ok) setPlans(res.data);
      else setMsg(res.error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const visible = plans.filter((p) => !p.archived || p.active);
  const archived = plans.filter((p) => p.archived && !p.active);
  async function archive(p: PlanCardDTO) {
    if (!p.archived && !confirm('¿Archivar esta versión? Quienes ya la estén usando podrán terminarla.'))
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
      <button className="min-h-11 px-3 text-xs text-zinc-300" onClick={() => void archive(p)}>
        {p.archived ? 'Restaurar versión' : 'Archivar versión'}
      </button>
    );

  const handleActivate = async (planId: string) => {
    if (pendingCount()) {
      setMsg('Sincroniza primero tus series en Hoy.');
      return;
    }
    if (plans.some((p) => p.active) && !confirm('¿Cambiar de programa? Conservarás tu historial.')) return;
    setActivating(planId);
    setMsg('');
    try {
      const result = await api('/api/plans', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'select', plan_id: planId }),
      });
      if (!result.ok) {
        setMsg(result.error.message);
        return;
      }
      clearAccountCache();
      setMsg('Plan activado. Se conservan tus marcas.');
      await loadPlans();
    } finally {
      setActivating(null);
    }
  };

  const handleCalibrate = async (payload: { ex_id: string; kg: number; reps: number }) => {
    if (pendingCount()) {
      setMsg('Sincroniza tus pendientes antes de calibrar.');
      return;
    }
    const res = await api<{ e1rm: number }>('/api/plans', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'calibrate', ...payload }),
    });
    if (res.ok) {
      clearAccountCache();
      setMsg('Marca calibrada · ' + res.data.e1rm + ' kg de fuerza estimada.');
    } else setMsg(res.error.message);
  };

  return (
    <main className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-[#A1A1AA]">Banco común</p>
          <h1 className="text-xl font-semibold tracking-tight">{COPY.nav.planes}</h1>
        </div>
        <Button variant="ghost" onClick={() => setCalOpen(true)}>
          {COPY.plans.calibrate}
        </Button>
      </header>

      {msg && (
        <p className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-2 text-xs text-[#6EE7B7]">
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
          {!visible.length && <p className="text-sm text-zinc-400">Aún no hay planes publicados.</p>}
          {visible.map((p) => (
            <div key={p.id}>
              <PlanCard plan={p} loading={activating === p.id} onActivate={handleActivate} />
              {manage(p)}
            </div>
          ))}
        </section>
      )}

      <Week key={plans.find((p) => p.active)?.id} />
      {admin && archived.length > 0 && (
        <details className="text-sm">
          <summary>Versiones archivadas ({archived.length})</summary>
          {archived.map((p) => (
            <div className="flex items-center justify-between" key={p.id}>
              <span>{p.title}</span>
              {manage(p)}
            </div>
          ))}
        </details>
      )}
      {admin && <AdminHash />}
      {admin && <ExcelImporter onImported={loadPlans} />}

      <CalibrateSheet open={calOpen} onClose={() => setCalOpen(false)} onCalibrate={handleCalibrate} />
    </main>
  );
}
