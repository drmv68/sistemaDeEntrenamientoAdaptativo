-- Solo lectura. No devuelve claves, hashes ni datos personales.
select count(*) as cuentas, count(*) filter (
  where pass_hash !~ '^\$2[aby]\$[0-9]{2}\$.{53}$'
) as requieren_nuevo_hash from public.users;
select relname as tabla, relrowsecurity as rls
from pg_class where relnamespace='public'::regnamespace
and relname in ('users','plans','logs','exercises');
