-- Ejecutar una vez para serializar altas simultáneas del mismo usuario.
begin;
create or replace function public.gym_watch_limit() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.revoked_at is null then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id, 675));
    if (select count(*) from public.user_watch_tokens
        where user_id = new.user_id and revoked_at is null and id <> new.id) >= 5 then
      raise exception 'watch_limit';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists gym_watch_limit on public.user_watch_tokens;
create trigger gym_watch_limit before insert or update of revoked_at,user_id
on public.user_watch_tokens for each row execute function public.gym_watch_limit();
commit;
