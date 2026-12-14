'use client';
import { useState } from 'react';

export function Plates() {
  const [target, setTarget] = useState(60);
  const [bar, setBar] = useState(20);
  let rest = Math.max(0, (target - bar) / 2);
  const plates = [25, 20, 15, 10, 5, 2.5, 1.25].flatMap((weight) => {
    const count = Math.floor(rest / weight);
    rest -= count * weight;
    return count ? [count + ' × ' + weight + ' kg'] : [];
  });
  return (
    <details className="rounded-2xl bg-zinc-900 p-4 text-sm">
      <summary>Calculadora de discos</summary>
      <div className="my-3 flex gap-3">
        {[target, bar].map((v, i) => (
          <label key={i} className="min-w-0 text-zinc-300">
            {i ? 'Barra (kg)' : 'Total (kg)'}
            <input
              className="mt-1 w-full rounded-lg bg-zinc-800 p-2"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={v || ''}
              onChange={(e) => (i ? setBar : setTarget)(Math.max(0, Number(e.target.value)))}
            />
          </label>
        ))}
      </div>
      {target < bar
        ? 'El total es menor que la barra.'
        : 'Por lado · ' + (plates.join(' + ') || 'Solo barra')}
      {rest > 0 && <p className="mt-2 text-amber-300">Faltan {rest.toFixed(2)} kg por lado.</p>}
    </details>
  );
}
