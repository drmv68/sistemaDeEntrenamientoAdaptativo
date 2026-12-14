'use client';
import {Week} from '@/ui/features/Week';
import {pendingCount} from '@/lib/offlineQueue';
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
      const res = await fetch('/api/plans');
      const json = (await res.json()) as { ok: boolean; data?: PlanCardDTO[] };
      if (json.ok && json.data) setPlans(json.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const handleActivate = async (planId: string) => {
    if(pendingCount()){ setMsg("Sincroniza primero tus series en Hoy.");return; }
    if(plans.some(p=>p.active) && !confirm("¿Cambiar de programa? Conservarás tu historial.")) return;
    setActivating(planId);
    setMsg('');
    try {
      const res = await fetch('/api/plans', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select', plan_id: planId }),
      });
      const json = (await res.json()) as { ok: boolean };
      if (json.ok) {
        setMsg('Plan activado. Tu fuerza aprendida se mantuvo intacta.');
        await loadPlans();
      }
    } finally {
      setActivating(null);
    }
  };

  const handleCalibrate = async (payload: { ex_id: string; kg: number; reps: number }) => {
    const res = await fetch('/api/plans', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'calibrate', ...payload }),
    });
    const json = (await res.json()) as { ok: boolean; data?: { e1rm: number } };
    if (json.ok && json.data) {
      setMsg(`Marca calibrada (e1RM ${json.data.e1rm} kg).`);
    }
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
          {plans.map((p) => (
            <PlanCard
              key={p.id}
              plan={p}
              loading={activating === p.id}
              onActivate={handleActivate}
            />
          ))}
        </section>
      )}

      <Week key={plans.find(p=>p.active)?.id} />
      {admin && <ExcelImporter onImported={loadPlans} />}

      <CalibrateSheet open={calOpen} onClose={() => setCalOpen(false)} onCalibrate={handleCalibrate} />
    </main>
  );
}
