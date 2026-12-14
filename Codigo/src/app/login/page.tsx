'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { COPY } from '@/config/copy';
import { Button } from '@/ui/primitives/Button';
import { Card } from '@/ui/primitives/Card';

export default function LoginPage() {
  const router = useRouter();
  const [id, setId] = useState('');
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
        body: JSON.stringify({ id: id.trim(), password }),
      });
      const json = (await res.json()) as { ok: boolean; error?: { message: string } };
      if (!json.ok) {
        setError(json.error?.message ?? COPY.login.error);
        return;
      }
      router.replace('/hoy');
      router.refresh();
    } catch {
      setError(COPY.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#121216]">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round">
            <path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{COPY.app.name}</h1>
        <p className="text-xs text-[#A1A1AA]">{COPY.app.tagline}</p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="user-id" className="block text-xs text-[#A1A1AA]">
              {COPY.login.id}
            </label>
            <input
              id="user-id"
              type="text"
              inputMode="numeric"
              autoComplete="username"
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="Ej. 1075000000"
              className="w-full min-h-[46px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-base text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="user-pass" className="block text-xs text-[#A1A1AA]">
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
              className="w-full min-h-[46px] rounded-xl border border-white/10 bg-black/40 px-3.5 text-base text-[#F4F4F5] placeholder:text-[#52525B] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[#FCA5A5]">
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
