// PGHOST, PGDATABASE, PGUSER, PGPORT y PGPASSFILE se configuran fuera del repositorio.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
if (!process.argv[2] || !process.env.PGHOST || !process.env.PGDATABASE || !process.env.PGUSER)
  throw Error('Configura PostgreSQL y especifica una carpeta privada fuera del repositorio.');
const dir = realpathSync(process.argv[2]);
const rel = relative(realpathSync(root), dir);
if (
  !isAbsolute(rel) &&
  rel !== '..' &&
  !rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/'))
)
  throw Error('El respaldo debe quedar fuera del repositorio.');
const dest = mkdtempSync(join(dir, 'gym-' + new Date().toISOString().slice(0, 10) + '-'));
const file = join(dest, 'gym.dump');
function run(command, args) {
  const result = spawnSync(command, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  if (result.error || result.status !== 0) throw Error('No se pudo completar ' + command);
  return result.stdout;
}
try {
  run('pg_dump', ['--no-password', '--format=custom', '--schema=public', '--no-owner', '--file', file]);
  chmodSync(file, 0o600);
  const toc = run('pg_restore', ['--list', file]);
  for (const name of [
    'users',
    'exercises',
    'plans',
    'logs',
    'user_plan_overrides',
    'watch_events',
    'user_watch_tokens',
    'external_activities',
  ])
    if (!toc.includes('TABLE DATA public ' + name + ' ')) throw Error('Falta la tabla ' + name);
  console.log('Respaldo creado. Índice verificado para las ocho tablas.', file);
} catch (e) {
  rmSync(dest, { recursive: true, force: true });
  throw e;
}
