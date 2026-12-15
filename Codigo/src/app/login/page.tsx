'use client';
import { useState, type FormEvent } from 'react';
import { COPY } from '@/config/copy';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export default function LoginPage() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), password }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message: string } };
      if (!json.ok) {
        setError(json.error?.message ?? COPY.login.error);
        return;
      }
      window.location.replace('/hoy');
    } catch {
      setError(COPY.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-hi)] bg-[var(--card)]">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--fire)"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{COPY.app.name}</h1>
        <p className="text-xs text-[var(--muted)]">{COPY.app.tagline}</p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="user-name" className="block text-xs text-[var(--muted)]">
              {COPY.login.name}
            </label>
            <input
              id="user-name"
              type="text"
              autoComplete="username"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Yuyu"
              className="w-full min-h-[46px] rounded-xl border border-[var(--border-hi)] bg-[var(--surface-inset)] px-3.5 text-base text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="user-pass" className="block text-xs text-[var(--muted)]">
              {COPY.login.password}
            </label>
            <input
              id="user-pass"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="w-full min-h-[46px] rounded-xl border border-[var(--border-hi)] bg-[var(--surface-inset)] px-3.5 text-base text-[var(--text)] placeholder:text-[var(--faint)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" full loading={loading}>
            {COPY.login.enter}
          </Button>
        </form>
      </Card>
    </main>
  );
}
