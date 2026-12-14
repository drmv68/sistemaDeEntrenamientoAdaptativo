## Acceso manual en Supabase
Antes de desplegar, comprueba que cada pass_hash sea bcrypt. Sustituye las claves antiguas que todavía sean texto plano. No se aceptan en el login.
En Codigo, con dependencias instaladas, usa Bash con entrada oculta

    read -rs clave; printf '%s' "$clave" | node scripts/hash.mjs; unset clave

Pega únicamente el hash en pass_hash desde el editor de tablas de Supabase. El ID debe ser único y permanente. Mantén el alta manual.
En Vercel configura GYM_ADMIN_IDS con tu ID (o IDs separados por coma) y vuelve a desplegar. Vacío bloquea la publicación de Excel para todos.
Antes de cambiar de versión, sincroniza los registros pendientes de la versión previa. Su cola sin propietario no se puede atribuir automáticamente.
