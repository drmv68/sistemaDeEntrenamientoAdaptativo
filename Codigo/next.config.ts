import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

// Solo el módulo de demostraciones consume este índice, generado al compilar.
const versions = Object.fromEntries(['guias','ejercicios'].flatMap(dir =>
  readdirSync('public/'+dir).filter(file=>file.endsWith('.svg')).map(file=>{
    const path='/'+dir+'/'+file;
    return [path,createHash('sha256').update(readFileSync('public'+path)).digest('hex').slice(0,16)];
  }),
));
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  env: {
    NEXT_PUBLIC_GUIDE_VERSIONS: JSON.stringify(versions),
    NEXT_PUBLIC_SHELL_BUILD:
      process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now()),
  },
  outputFileTracingIncludes: { '/api/plans': ['./data/plans/*.xlsx'] },
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['xlsx', 'bcryptjs'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
