-- Esquema de base de datos para Supabase (PostgreSQL + JSONB).
-- Pegar completo en Supabase > SQL Editor y ejecutar.
-- Seguridad: RLS activado SIN políticas públicas; solo el servidor (service_role) lee/escribe.

create extension if not exists pgcrypto;

-- 1) Usuarios (el admin los agrega o quita manualmente aquí)
create table if not exists public.users (
  id text primary key,
  name text not null,
  sex char(1) not null check (sex in ('M', 'F')),
  pass_hash text not null,
  weight_kg numeric not null check (weight_kg > 0),
  height_cm numeric,
  level text not null default 'intermedio' check (level in ('novato', 'intermedio', 'avanzado')),
  state_obj jsonb not null default '{
    "active_plan_id": null,
    "plan_start_date": null,
    "e1rm_map": {},
    "custom_swaps": {},
    "step_overrides": {},
    "day_moves": {},
    "deload_flag": false,
    "deload_until": null,
    "plan_history": [],
    "body_weights": []
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) Catálogo de ejercicios
create table if not exists public.exercises (
  id text primary key,
  name text not null,
  step_kg numeric not null default 2.5 check (step_kg > 0),
  is_compound boolean not null default false,
  base_ratio numeric not null default 0.3 check (base_ratio > 0),
  meta_obj jsonb not null
);

-- 3) Banco común de planes
create table if not exists public.plans (
  id text primary key,
  title text not null,
  weeks_total int not null check (weeks_total > 0),
  plan_obj jsonb not null,
  created_at timestamptz not null default now()
);

-- 4) Registros de entrenamiento (sesiones diarias)
create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  session_date date not null default current_date,
  week_num int not null check (week_num > 0),
  day_key text not null,
  status text check (status in ('fire', 'solid', 'tired')),
  log_obj jsonb not null default '{"sets":[],"checkin":{"sleep_h":7,"energy":3,"pain":0},"swaps":{}}'::jsonb,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, session_date, day_key)
);

create index if not exists idx_logs_user_date
  on public.logs (user_id, session_date desc);

-- 5) Personalizaciones dispersas del plan por usuario (solo guarda diferencias respecto al plan original)
create table if not exists public.user_plan_overrides (
  user_id text not null references public.users(id) on delete cascade,
  plan_id text not null references public.plans(id) on delete cascade,
  goal text not null default 'muscle' check (goal in ('muscle', 'cut', 'strength', 'balance')),
  overrides_obj jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_id)
);

-- Trigger automático para updated_at en users y user_plan_overrides
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_plan_overrides_updated_at on public.user_plan_overrides;
create trigger trg_user_plan_overrides_updated_at
  before update on public.user_plan_overrides
  for each row execute function public.set_updated_at();

-- Row Level Security: bloquea acceso anónimo directo desde navegador
alter table public.users enable row level security;
alter table public.exercises enable row level security;
alter table public.plans enable row level security;
alter table public.logs enable row level security;
alter table public.user_plan_overrides enable row level security;

-- Permisos explícitos únicamente para el servidor (service_role / sb_secret_...)
revoke all on table public.users, public.exercises, public.plans, public.logs, public.user_plan_overrides from anon, authenticated;
grant usage on schema public to service_role;
grant all on table public.users, public.exercises, public.plans, public.logs, public.user_plan_overrides to service_role;
