import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface ManifestShape {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: { src: string; type: string; purpose?: string }[];
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !full.includes('__tests__')) out.push(full);
  }
  return out;
}

describe('F7 — PWA y auditoría de seguridad cliente/servidor', () => {
  it('manifest.json válido con íconos SVG existentes en public/', () => {
    const raw = readFileSync(join(process.cwd(), 'public', 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as ManifestShape;

    expect(manifest.name).toBe('GYM Adaptativo');
    expect(manifest.short_name).toBe('GYM');
    expect(manifest.start_url).toBe('/hoy');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#09090B');
    expect(manifest.background_color).toBe('#09090B');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    for (const ic of manifest.icons) {
      const file = join(process.cwd(), 'public', ic.src.replace(/^\//, ''));
      expect(existsSync(file)).toBe(true);
    }
  });

  it('ningún componente cliente importa secretos de servidor ni supabase.ts', () => {
    const files = walkFiles(join(process.cwd(), 'src'));
    for (const f of files) {
      const content = readFileSync(f, 'utf8');
      if (!content.trimStart().startsWith("'use client'")) continue;
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(content).not.toContain('JWT_SECRET');
      expect(content).not.toContain('@/lib/supabase');
      expect(content).not.toContain('@/lib/auth');
    }
  });
});
