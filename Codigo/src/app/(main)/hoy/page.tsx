'use client';
import Link from 'next/link';
import { useState } from 'react';
import { COPY } from '@/config/copy';
import { CATALOG_BY_ID } from '@/config/exerciseCatalog';
import { ReadinessEngine } from '@/engines';
import { getMockSession } from '@/lib/mockData';
import type { CheckIn, SessionDTO, SetLog } from '@/types/contracts';
import { DailyCheckIn } from '@/ui/features/DailyCheckIn';
import { ExerciseCard } from '@/ui/features/ExerciseCard';
import { SessionHeader } from '@/ui/features/SessionHeader';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';
import { StatusPill } from '@/ui/primitives/StatusPill';

export default function HoyPage() {
  const [session, setSession] = useState<SessionDTO>(() => getMockSession());
  const [closedResult, setClosedResult] = useState<SessionDTO['status']>(null);

  const totalSets = session.items.reduce((acc, it) => acc + it.prediction.sets, 0);
  const doneSets = session.items.reduce((acc, it) => acc + it.done.length, 0);

  const handleSet = (exId: string, set: SetLog) => {
    setSession((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.ex_id === exId ? { ...it, done: [...it.done, set] } : it,
      ),
    }));
  };

  const handleSwap = (fromId: string, toId: string) => {
    const sub = CATALOG_BY_ID.get(toId);
    if (!sub) return;
    setSession((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.ex_id === fromId
          ? {
              ...it,
              ex_id: sub.id,
              name: sub.name,
              step_kg: sub.step_kg,
              layer1: { tip: sub.meta_obj.simple_tip, media_query: sub.meta_obj.media_query },
              layer2: { ...it.layer2, science: sub.meta_obj.tech_science },
            }
          : it,
      ),
    }));
  };

  const handleCheckIn = (checkin: CheckIn) => {
    const r = new ReadinessEngine();
    const out = r.compute({ checkin, perf: [] });
    r.dispose();
    setSession((prev) => ({ ...prev, status: out.status }));
  };

  if (session.plan_finished || session.items.length === 0) {
    return (
      <main className="space-y-4">
        <Card className="space-y-3 text-center py-8">
          <h1 className="text-lg font-semibold">
            {session.plan_finished ? COPY.session.noPlan : COPY.session.restDay}
          </h1>
          <p className="text-xs text-[#A1A1AA]">{COPY.statusHint.rest}</p>
          <Link href="/planes" className="inline-block">
            <Button>{COPY.nav.planes}</Button>
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main className="space-y-4">
      <SessionHeader
        session={session}
        doneSets={doneSets}
        totalSets={totalSets}
        onSelectDay={(dk) => setSession((prev) => ({ ...prev, day_key: dk }))}
      />

      <DailyCheckIn onSave={handleCheckIn} />

      <section className="space-y-3" aria-label="Ejercicios de hoy">
        {session.items.map((item) => (
          <ExerciseCard
            key={item.ex_id}
            item={item}
            disabled={!session.editable || Boolean(closedResult)}
            onSet={(s) => handleSet(item.ex_id, s)}
            onSwap={handleSwap}
          />
        ))}
      </section>

      {closedResult ? (
        <Card state={closedResult} className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Sesión guardada</p>
            <p className="text-xs text-[#A1A1AA]">{COPY.statusHint[closedResult]}</p>
          </div>
          <StatusPill status={closedResult} />
        </Card>
      ) : (
        <Button
          full
          size="lg"
          disabled={doneSets === 0}
          onClick={() => setClosedResult(session.status ?? 'solid')}
        >
          {COPY.session.finish}
        </Button>
      )}
    </main>
  );
}
