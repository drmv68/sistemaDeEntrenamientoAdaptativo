MODULO: supabase/ (BD)  — Fase F0 (schema) / F5 (seed)
schema.sql (pegar en Supabase > SQL Editor):
  extension pgcrypto. 4 tablas:
  users(id text pk, name text not null, sex char(1) check in ('M','F'), pass_hash text not null,
        weight_kg numeric not null, height_cm numeric, level text default 'intermedio'
        check in ('novato','intermedio','avanzado'), state_obj jsonb not null default '{}',
        created_at timestamptz default now(), updated_at timestamptz default now())
  exercises(id text pk, name text not null, step_kg numeric not null default 2.5,
        is_compound boolean default false, base_ratio numeric default 0.3, meta_obj jsonb not null)
  plans(id text pk, title text not null, weeks_total int not null, plan_obj jsonb not null,
        created_at timestamptz default now())
  logs(id uuid pk default gen_random_uuid(), user_id text references users(id) on delete cascade,
        plan_id text references plans(id), session_date date not null, week_num int not null,
        day_key text not null, status text check in ('fire','solid','tired') null,
        log_obj jsonb not null, closed_at timestamptz null, created_at timestamptz default now(),
        unique(user_id, session_date, day_key))
  indice logs(user_id, session_date desc). Trigger updated_at en users.
  ALTER TABLE ... ENABLE ROW LEVEL SECURITY en las 4 (sin politicas = cliente anonimo bloqueado).
  Crear usuarios con hashes bcrypt siguiendo docs/ACCESO.md.
seed.sql: INSERT del catalogo base de ejercicios (copiar de src/config/exerciseCatalog.ts). Los planes
  se cargan con el importador (/planes) o con planService.seedDefaults().

Respaldo privado del esquema public
Usa los clientes pg_dump y pg_restore compatibles con la versión de PostgreSQL del proyecto.
Configura PGHOST, PGPORT, PGUSER, PGDATABASE, PGSSLMODE y PGPASSFILE fuera del repositorio.
Ejecuta desde Codigo: node scripts/backup.mjs /ruta/privada/cifrada
El archivo contiene datos personales y hashes. Guárdalo en una unidad cifrada con acceso restringido.
El script verifica el índice. Para comprobar una restauración usa solo una base vacía de pruebas
con los roles de Supabase: pg_restore --exit-on-error --no-owner --dbname=prueba gym.dump
Ejecuta verify.sql en esa copia y compara los recuentos. Nunca uses producción como destino.
