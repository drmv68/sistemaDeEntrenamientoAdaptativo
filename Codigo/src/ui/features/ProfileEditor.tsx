'use client';
import { useState } from 'react';
import { api } from '@/lib/apiClient';
import { pendingCount } from '@/lib/offlineQueue';
import { UI_EVENTS } from '@/ui/Account';
import { cachedData, invalidateCachePaths, useApi } from '@/ui/hooks/useApi';
import type { Profile } from '@/types/contracts';
import { Button } from '@/ui/primitives/Button';

export function ProfileEditor({ profile, onSaved }: { profile: Profile; onSaved: (saved: Profile) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field =
    'mt-1 w-full rounded-xl border border-[var(--border-hi)] bg-[var(--surface-inset)] px-3 py-2 text-base tabular-nums text-[var(--text)]';
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (pendingCount()) {
          setError('Sincroniza los registros pendientes en Hoy antes de editar.');
          return;
        }
        const data = new FormData(e.currentTarget);
        const weight = Number(data.get('kg'));
        const height = data.get('height') ? Number(data.get('height')) : null;
        const patch = {
          ...(weight !== profile.weight_kg ? { body_kg: weight } : {}),
          ...(height !== profile.height_cm ? { height_cm: height } : {}),
        };
        if (!Object.keys(patch).length) {
          setError('Las medidas ya están al día.');
          return;
        }
        setBusy(true);
        setError('');
        const res = await api<{ profile: Profile }>('/api/progress', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        setBusy(false);
        if (!res.ok) {
          setError(res.error.status ? res.error.message : 'No se guardaron las medidas. Revisa la conexión.');
          return;
        }
        invalidateCachePaths(['/api/progress', '/api/session']);
        onSaved(res.data.profile);
        window.dispatchEvent(new CustomEvent(UI_EVENTS.profileUpdated, { detail: res.data.profile }));
      }}
    >
      <p className="text-xs text-[var(--muted)]">Nivel · {profile.level}</p>
      <div className="grid grid-cols-2 gap-2 text-xs text-[var(--text-soft)]">
        <label>
          Peso (kg)
          <input
            className={field}
            required
            name="kg"
            type="number"
            inputMode="decimal"
            min="25"
            max="300"
            step="any"
            defaultValue={profile.weight_kg}
          />
        </label>
        <label>
          Altura (cm)
          <input
            className={field}
            name="height"
            type="number"
            inputMode="decimal"
            min="120"
            max="230"
            step="any"
            placeholder="Opcional"
            defaultValue={profile.height_cm ?? ''}
          />
        </label>
      </div>
      {error && (
        <p className="text-xs text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" loading={busy} size="sm" full>
        Guardar medidas
      </Button>
    </form>
  );
}

export function DrawerProfile() {
  const { data, error, mutate } = useApi<Profile>('/api/progress?profile', { staleTimeMs: 60_000 });
  const profile = data ?? cachedData<{ profile?: Profile }>('/api/progress')?.profile ?? null;
  const [saved, setSaved] = useState(false);
  if (!profile)
    return (
      <p role="status" className="text-xs text-[var(--muted)]">
        {error ?? 'Cargando medidas…'}
      </p>
    );
  return (
    <div onChange={() => setSaved(false)}>
      <ProfileEditor
        key={profile.weight_kg + '-' + profile.height_cm}
        profile={profile}
        onSaved={(next) => {
          mutate(next);
          setSaved(true);
        }}
      />
      {saved && (
        <p role="status" className="mt-2 text-xs text-[var(--accent)]">
          Medidas guardadas
        </p>
      )}
    </div>
  );
}
