-- Solo lectura. Cada tabla debe existir, con RLS y sin privilegios de lectura o escritura del navegador.
with expected(name) as (
  values ('users'),('plans'),('logs'),('exercises'),('user_plan_overrides'),
         ('user_watch_tokens'),('watch_events'),('external_activities')
)
select e.name as tabla, c.oid is not null as presente, coalesce(c.relrowsecurity,false) as rls,
  coalesce(not (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')),false) as privada
from expected e left join pg_class c on c.relname=e.name and c.relnamespace='public'::regnamespace
order by e.name;
select count(*) as cuentas, count(*) filter (
  where pass_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$'
) as requieren_nuevo_hash from public.users;
