# Entrenamiento adaptativo · verificación

## Configuración
Las cuatro tablas existentes siguen siendo suficientes. No borres tablas ni repitas la carga inicial de producción. Revisa ACCESO.md y DEPLOY.txt. En Planes, como administrador, usa Importar Excel y Revisar Excel del despliegue. El banco reconoce el contenido por huella SHA-256. Publicar otra versión conserva las inscripciones anteriores. En las nuevas activaciones, day_key en logs incluye el identificador del ciclo tras @. La interfaz lo separa al leer.

La sincronización manual hacia Google Calendar es opcional. Sin configuración, cada turno abre un evento editable. Para enviar la semana completa activa Calendar API en Google Cloud, crea un cliente OAuth web, registra los orígenes de la aplicación y configura NEXT_PUBLIC_GOOGLE_CLIENT_ID antes de compilar. El token solo se usa en memoria, con permiso calendar.events.owned. Se actualizan eventos de la semana por turno. No se importan cambios de Google ni se borran eventos anteriores. El usuario confirma los horarios propuestos de Bogotá (07–08 y 17–18).

## Qué medir
La comparación semanal usa la misma fecha menos siete días, turno y ciclo. Se promedian cambios porcentuales por ejercicio de fuerza común, con la mejor serie de 1 a 12 repeticiones, sin RIR. No estima porcentajes con datos ausentes. El tiempo transcurrido entre registros excluye el calentamiento anterior a la primera serie. La proyección selecciona la última marca o una tendencia según error retrospectivo. La confianza es orientativa. El intervalo entre registros incluye la ejecución.

## Comprobaciones antes de publicar
1. Ejecutar npm ci, npm run typecheck, npm run lint, npm test y npm run build en Codigo.
2. En una cuenta de prueba abrir Hoy, guardar, corregir y deshacer una serie. Completar AM, corregir la última sesión y abrir PM. El segundo turno sigue abierto.
3. Con el turno cargado y el service worker activo, cortar la conexión, anotar, recargar y reconectar. Confirmar que se guarda una sola vez. Simular un conflicto y comprobar la exportación de revisados, la cancelación y la limpieza sin borrar los pendientes. Cerrar sesión en dispositivos compartidos.
4. Revisar Progreso, descarga CSV, catálogo, incremento y agenda. Verificar que una cuenta sin permiso no pueda publicar.
5. Verificar contra un proyecto Supabase de pruebas que las escrituras condicionales den conflicto si cambia la revisión. La sesión usa una escritura atómica por fila y un cierre reanudable con recibo entre tablas. No es una transacción SQL entre tablas.
6. Probar avisos y pantalla activa con permiso del usuario en el equipo final. El descanso necesita que el navegador permita ejecutar la aplicación. El modo sin conexión permite retomar turnos descargados hoy, no crear una sesión nueva desde cero.

## Avisos opcionales
En Planes → Esta semana, activa los avisos de entrenamiento en el dispositivo. El navegador intenta avisar entre las 6:45 y las 7:00 o entre las 16:45 y las 17:00 (Bogotá) si el turno sigue sin empezar. Comprueba la agenda actual antes de avisar. Cada cuenta tiene su preferencia y se guarda el último turno avisado. No hay envío desde el servidor. La app debe seguir ejecutándose, con conexión y sin registros pendientes. Si necesitas avisos con la aplicación cerrada, configura los recordatorios del evento en Google Calendar. Los avisos de descanso se activan por separado en Hoy.

## Progresión de carga
El RIR omitido usa el objetivo del turno en la memoria. El cero explícito se conserva. El resumen semanal sigue comparando repeticiones y carga sin esfuerzo estimado. No se reescribe el historial cerrado. Para subir el peso hay que completar todas las series sin dolor, con técnica mínima 4 y último RIR al menos igual al objetivo. En técnica normal todas las series deben alcanzar el máximo de repeticiones. En técnicas avanzadas cuenta la primera serie para ese máximo. Se mantiene la carga salvo en drop set, que permite reducirla y usa como referencia la carga inicial. Las descargas tienen prioridad.

Se mide la fracción de hasta doce marcas recientes que igualaron o superaron la fuerza requerida para el nuevo peso con repeticiones mínimas y RIR meta. Es frecuencia histórica, no una predicción clínica. Un novato usa un salto. El segundo salto exige tendencia no negativa, última marca suficiente y ninguna caída en curso. Para intermedio exige al menos seis muestras, todas suficientes, y hasta 4 % total. Para avanzado exige al menos cuatro, tres de cada cuatro suficientes y hasta 5 % total. Estos umbrales son criterios iniciales del producto. No se agregan series.

Hoy → Exportar JSON guarda los registros apartados por errores 400, 403, 404 y 409. Limpiar revisados solicita confirmación y solo elimina las copias locales de esa cuenta. Los registros pendientes de envío se conservan. Los fallos transitorios se reintentan con espera creciente de 5 a 60 segundos. Si cambia una fecha que ya se sincronizó en Calendar, el evento anterior no se borra automáticamente. La primera sincronización tras el cambio de identificadores puede duplicar eventos antiguos.

## Calentamiento y recuperación
El calentamiento es orientativo y no escribe series. Los porcentajes se redondean al incremento disponible y se omiten pesos nulos, repetidos o que ya alcanzan la carga efectiva. El semáforo solo aparece con datos declarados. Al guardar una serie se ocultan las rampas para su músculo principal durante ese turno. En prensa y hack, la calculadora parte de una base de 0 kg para contar solo los discos.

En la hoja META, la clave `turnos_opcionales` acepta nombres de turno PM separados por comas, por ejemplo `jue_pm`. También puedes usar `4:jue_pm?` en `horario`. En RUTINA conserva `jue_pm` sin el signo. Las dos listas se combinan. Si dejas la clave vacía y no hay marcas, todos los turnos son obligatorios. Los planes anteriores sin declaración explícita siguen usando la descripción. Un registro propio del PM tiene prioridad sobre el AM.

La alerta de fatiga compara los dos primeros y los dos últimos ejercicios distintos por hora de registro. Usa la misma estimación de fuerza que el resumen semanal. Exige tres sesiones cerradas del mismo ciclo y turno con los mismos cuatro ejercicios en los extremos, excluye descargas y pide dos descensos medios finales superiores al 5 % y peores que los iniciales. No cambia el plan.
