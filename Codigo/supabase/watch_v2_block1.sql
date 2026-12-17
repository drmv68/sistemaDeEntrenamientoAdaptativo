-- GYM · Reloj V2, bloque 1. Ejecutar después de schema.sql, antes de desplegar.
-- Solo service_role. Las mediciones siguen dentro de logs.log_obj.sets (JSONB).
begin;

create table if not exists public.user_watch_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  watch_type text not null check (watch_type in ('apple_watch','other')),
  device_name text check (length(device_name) <= 80),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists watch_tokens_owner on public.user_watch_tokens(user_id, revoked_at);

create table if not exists public.watch_events (
  user_id text not null references public.users(id) on delete cascade,
  event_id text not null check (length(event_id) between 1 and 512),
  session_id text not null,
  action text not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  receipt jsonb not null,
  created_at timestamptz not null default now(),
  primary key(user_id, event_id)
);
create index if not exists watch_session_events on public.watch_events(user_id,session_id,created_at);

create table if not exists public.external_activities (
  user_id text not null references public.users(id) on delete cascade,
  provider text not null,
  external_activity_id text not null,
  log_id uuid not null references public.logs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,provider,external_activity_id)
);
create index if not exists external_log on public.external_activities(log_id);

alter table public.user_watch_tokens enable row level security;
alter table public.watch_events enable row level security;
alter table public.external_activities enable row level security;
revoke all on public.user_watch_tokens, public.watch_events, public.external_activities from public, anon, authenticated;
grant select, insert, update, delete on public.user_watch_tokens, public.watch_events, public.external_activities to service_role;

-- Reservar el archivo en la misma transacción de su importación, incluso entre AM y PM.
create or replace function public.gym_reserve_fit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.log_obj->>'fit_activity' = new.log_obj->>'fit_activity' then
    return new;
  end if;
  insert into public.external_activities(user_id,provider,external_activity_id,log_id)
  values (new.user_id,'fit',new.log_obj->>'fit_activity',new.id)
  on conflict do nothing;
  if not found and not exists (
    select 1 from public.external_activities where user_id=new.user_id and provider='fit'
      and external_activity_id=new.log_obj->>'fit_activity' and log_id=new.id
  ) then
    raise exception 'fit_conflict' using errcode='23505';
  end if;
  return new;
end $$;
revoke all on function public.gym_reserve_fit() from public, anon, authenticated;
grant execute on function public.gym_reserve_fit() to service_role;
drop trigger if exists gym_fit_once on public.logs;
create trigger gym_fit_once after insert or update of log_obj on public.logs
for each row when (new.log_obj->>'fit_activity' is not null)
execute function public.gym_reserve_fit();

-- Registrar la primera copia, sin alterar ni eliminar entrenamientos históricos.
insert into public.external_activities(user_id,provider,external_activity_id,log_id)
select distinct on (user_id,log_obj->>'fit_activity') user_id,'fit',log_obj->>'fit_activity',id
from public.logs where log_obj->>'fit_activity' is not null
order by user_id,log_obj->>'fit_activity',created_at,id
on conflict do nothing;

-- El servidor calcula el cambio. PostgreSQL verifica que las tres versiones
-- leídas (usuario, turno y ajustes) sigan vigentes antes de escribir.
create or replace function public.gym_close_v2(
  p_log jsonb, p_revision text, p_changes jsonb,
  p_override_version timestamptz, p_overrides jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  proposed public.logs := jsonb_populate_record(null::public.logs, p_log);
  cur public.logs;
  st jsonb;
  obj jsonb := proposed.log_obj;
  receipt text := obj->>'receipt';
  override_version timestamptz;
  historical boolean;
  applied boolean;
begin
  if nullif(receipt,'') is null or proposed.closed_at is null
    or jsonb_typeof(obj->'sets') is distinct from 'array' or jsonb_array_length(obj->'sets') = 0 then
    raise exception 'invalid_close' using errcode='22023';
  end if;
  select state_obj into strict st from public.users where id=proposed.user_id for update;
  select * into cur from public.logs where user_id=proposed.user_id
    and session_date=proposed.session_date and day_key=proposed.day_key for update;

  if cur.closed_at is not null and cur.log_obj->>'receipt'=receipt
    and not coalesce((cur.log_obj->>'pending_close')::boolean,false) then
    return 'replay';
  end if;
  if cur.id is distinct from proposed.id or (cur.id is null and not coalesce((obj->>'retroactive')::boolean,false))
    or (cur.id is not null and cur.plan_id is distinct from proposed.plan_id)
    or (cur.log_obj->>'revision') is distinct from (obj->>'revision')
    or (st->>'revision') is distinct from p_revision
    or (st->>'active_plan_id') is distinct from proposed.plan_id
    or (st->>'run_id') is distinct from (obj->>'run_id') then
    return 'conflict';
  end if;

  applied := coalesce(st->'receipts' ? receipt, false);
  historical := p_changes is null or exists (
    select 1 from public.logs l where l.user_id=proposed.user_id and l.closed_at is not null
      and l.id is distinct from cur.id and l.session_date>=proposed.session_date
      and (l.session_date>proposed.session_date or
        (cur.closed_at is not null and l.closed_at>=cur.closed_at
         and coalesce(st->'receipts'->>-1,'') is distinct from receipt))
      and not coalesce((l.log_obj->>'pending_close')::boolean,false)
      and not coalesce((l.log_obj->>'history_only')::boolean,false)
  ) or exists (
    select 1 from jsonb_array_elements(obj->'sets') s
    where (st->'e1rm_map'->(s->>'ex_id')->>'updated')::date > proposed.session_date
  );
  if not historical and not applied then
    select updated_at into override_version from public.user_plan_overrides
      where user_id=proposed.user_id and plan_id=proposed.plan_id for update;
    if override_version is distinct from p_override_version then return 'conflict'; end if;
    if (p_changes->'receipts'->>-1) is distinct from receipt then
      raise exception 'invalid_receipt' using errcode='22023';
    end if;
    update public.users set state_obj=st || p_changes || jsonb_build_object('revision',gen_random_uuid())
      where id=proposed.user_id;
    if p_overrides is not null then
      if override_version is null then
        insert into public.user_plan_overrides(user_id,plan_id,goal,overrides_obj)
          values(proposed.user_id,proposed.plan_id,p_overrides->>'goal',p_overrides->'overrides_obj');
      else
        update public.user_plan_overrides set goal=p_overrides->>'goal', overrides_obj=p_overrides->'overrides_obj'
          where user_id=proposed.user_id and plan_id=proposed.plan_id;
      end if;
    end if;
  elsif not applied then
    obj := (obj - 'prior' - 'records' - 'declined') || '{"history_only":true}'::jsonb;
  end if;
  obj := obj || jsonb_build_object('pending_close',false,'revision',gen_random_uuid(),
                                   'sync_rev',coalesce((cur.log_obj->>'sync_rev')::integer,0)+1);
  if cur.id is null then
    insert into public.logs(user_id,plan_id,session_date,day_key,week_num,status,closed_at,log_obj)
      values(proposed.user_id,proposed.plan_id,proposed.session_date,proposed.day_key,
             proposed.week_num,proposed.status,proposed.closed_at,obj);
  else
    update public.logs set log_obj=obj,closed_at=proposed.closed_at,status=proposed.status where id=cur.id;
  end if;
  return case when applied then 'replay' when historical then 'history' else 'applied' end;
end $$;
revoke all on function public.gym_close_v2(jsonb,text,jsonb,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.gym_close_v2(jsonb,text,jsonb,timestamptz,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
