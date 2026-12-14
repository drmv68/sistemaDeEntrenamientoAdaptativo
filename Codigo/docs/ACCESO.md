## Acceso manual en Supabase
Con supabase/verify.sql comprueba que cada pass_hash sea bcrypt. Sustituye las claves antiguas que todavía sean texto plano. No se aceptan en el login.
En Codigo, con dependencias instaladas, usa Bash con entrada oculta

    read -rs clave; printf '%s' "$clave" | node scripts/hash.mjs; unset clave

Pega únicamente el hash en pass_hash desde el editor de tablas de Supabase. El ID debe ser único y permanente. Mantén el alta manual.
En Vercel configura GYM_ADMIN_IDS con tu ID (o IDs separados por coma) y vuelve a desplegar. Vacío bloquea la publicación de Excel para todos.
Antes de cambiar de versión, sincroniza los registros pendientes de la versión previa. Su cola sin propietario no se puede atribuir automáticamente.

Para crear un hash desde PowerShell 7, dentro de Codigo y después de npm ci, usa

    Read-Host -MaskInput "Clave inicial" | node scripts/hash.mjs

Comprueba que el script haya devuelto un hash antes de guardar el usuario. Para usuarios antiguos que no tengan bcrypt, asigna una clave nueva. Los hashes bcrypt actuales se conservan.

En Planes → Generar hash bcrypt, la API administrativa devuelve una sal de coste 12. El navegador calcula el hash y permite copiarlo. La clave no se envía al servidor. El alta sigue siendo manual en public.users. Para entrar, el ID exacto tiene prioridad. Un nombre completo o primer nombre admite tildes y espacios variables. Usa el ID si hay más de seis candidatos o si varias cuentas comparten nombre y clave.

Archivar una versión conserva el programa y sus registros para quienes siguen entrenando. Las nuevas activaciones quedan bloqueadas hasta restaurarla. No se necesita una migración SQL.
