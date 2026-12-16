# Entrenamiento adaptativo · verificación

## Configuración
Esta actualización usa el esquema de cinco tablas de supabase/schema.sql y las columnas existentes weight_kg y height_cm. No borres tablas ni repitas la carga inicial de producción. Revisa ACCESO.md y DEPLOY.txt. En Planes, como administrador, usa Importar Excel y Revisar Excel del despliegue. El banco reconoce el contenido por huella SHA-256. Publicar otra versión conserva las inscripciones anteriores. En las nuevas activaciones, day_key en logs incluye el identificador del ciclo tras @. La interfaz lo separa al leer.

La sincronización manual hacia Google Calendar es opcional. Sin configuración, cada turno abre un evento editable. Para enviar la semana completa activa Calendar API en Google Cloud, crea un cliente OAuth web, registra los orígenes de la aplicación y configura NEXT_PUBLIC_GOOGLE_CLIENT_ID antes de compilar. El token solo se usa en memoria, con permiso calendar.events.owned. Se actualizan eventos de la semana por turno. No se importan cambios de Google ni se borran eventos anteriores. El usuario confirma los horarios propuestos de Bogotá (07–08 y 17–18).

## Qué medir
La comparación semanal usa la misma fecha menos siete días, turno y ciclo. Se promedian cambios porcentuales por ejercicio de fuerza común, con la mejor serie de 1 a 30 repeticiones, sin RIR. No estima porcentajes con datos ausentes. El tiempo transcurrido entre registros excluye el calentamiento anterior a la primera serie. La proyección selecciona la última marca o una tendencia según error retrospectivo. La confianza es orientativa. El intervalo entre registros incluye la ejecución.

## Comprobaciones antes de publicar
1. Ejecutar npm ci, npm run typecheck, npm run lint, npm test y npm run build en Codigo.
2. En una cuenta de prueba abrir Hoy, guardar, corregir y deshacer una serie. Completar AM, corregir la última sesión y abrir PM. El segundo turno sigue abierto.
3. Con el turno cargado y el service worker activo, cortar la conexión, anotar, recargar y reconectar. Confirmar que se guarda una sola vez. Simular un conflicto y comprobar la exportación de revisados, la cancelación y la limpieza sin borrar los pendientes. Cerrar sesión en dispositivos compartidos.
4. Revisar Progreso, descarga CSV, catálogo, incremento y agenda. Verificar que una cuenta sin permiso no pueda publicar.
5. Verificar contra un proyecto Supabase de pruebas que las escrituras condicionales den conflicto si cambia la revisión. La sesión usa una escritura atómica por fila y un cierre reanudable con recibo entre tablas. No es una transacción SQL entre tablas.
6. Probar avisos y pantalla activa con permiso del usuario en el equipo final. El descanso necesita que el navegador permita ejecutar la aplicación. El modo sin conexión permite retomar turnos descargados hoy, no crear una sesión nueva desde cero.

## Avisos opcionales
El menú lateral reúne la exportación de calendario y los avisos de descanso. Comprueba los recordatorios en tu aplicación de calendario. El temporizador de descanso funciona mientras el navegador permite ejecutar la aplicación.

## Progresión de carga
El esfuerzo se estima por serie usando el rendimiento y el historial. A falta de una estimación se usa el objetivo del turno. El cero explícito se conserva. El resumen semanal sigue comparando repeticiones y carga sin esfuerzo estimado. No se reescribe el historial cerrado. Para subir el peso hay que completar todas las series sin dolor, con técnica mínima 4 y último RIR al menos igual al objetivo. En técnica normal todas las series deben alcanzar el máximo de repeticiones. En técnicas avanzadas cuenta la primera serie para ese máximo. Se mantiene la carga salvo en drop set, que permite reducirla y usa como referencia la carga inicial. Las descargas tienen prioridad.

Se mide la fracción de hasta doce marcas recientes que igualaron o superaron la fuerza requerida para el nuevo peso con repeticiones mínimas y RIR meta. Es frecuencia histórica, no una predicción clínica. Un novato usa un salto. El segundo salto exige tendencia no negativa, última marca suficiente y ninguna caída en curso. Para intermedio exige al menos seis muestras, todas suficientes, y hasta 4 % total. Para avanzado exige al menos cuatro, tres de cada cuatro suficientes y hasta 5 % total. Estos umbrales son criterios iniciales del producto. En el objetivo de ganar músculo se puede sumar una serie por estancamiento. Tras un aumento se reinicia el contador y se exigen 14 días desde el último ajuste antes del siguiente aumento.

En Hoy se muestra la causa del primer conflicto con opción de guardar una copia. Descartar aviso pide confirmación y elimina solo el registro mostrado de esa cuenta. Las demás operaciones y sus copias se conservan. Los fallos transitorios se reintentan con espera creciente de 5 a 60 segundos. Si cambia una fecha que ya se sincronizó en Calendar, el evento anterior no se borra automáticamente. La primera sincronización tras el cambio de identificadores puede duplicar eventos antiguos.

## Calentamiento y recuperación
El calentamiento es orientativo y no escribe series. Los porcentajes se redondean al incremento disponible y se omiten pesos nulos, repetidos o que ya alcanzan la carga efectiva. El semáforo solo aparece con datos declarados. Al guardar una serie se ocultan las rampas para su músculo principal durante ese turno. El menú toma los pesos de los ejercicios compuestos del turno descargado.

En la hoja META, la clave `turnos_opcionales` acepta nombres de turno PM separados por comas, por ejemplo `jue_pm`. También puedes usar `4:jue_pm?` en `horario`. En RUTINA conserva `jue_pm` sin el signo. Las dos listas se combinan. Si dejas la clave vacía y no hay marcas, todos los turnos son obligatorios. Los planes anteriores sin declaración explícita siguen usando la descripción. Un registro propio del PM tiene prioridad sobre el AM.

La alerta de fatiga compara los dos primeros y los dos últimos ejercicios distintos por hora de registro. Usa la misma estimación de fuerza que el resumen semanal. Exige tres sesiones cerradas del mismo ciclo y turno con los mismos cuatro ejercicios en los extremos, excluye descargas y pide dos descensos medios finales superiores al 5 % y peores que los iniciales. No cambia el plan.

## Verificación para retomar el proyecto

- En Hoy, probar un turno con una sola ficha y otro con varias. Auto abre de una en una al acercarse al final de la pila, conserva las demás agrupadas y recoge al volver arriba. Apiladas abre una por toque. Desplegadas mantiene todas abiertas. La vista se recuerda por cuenta.
- Probar ambas paletas. Editar peso y altura en el menú y sobre el mapa. Comprobar que cambiar solo la altura conserva el historial de peso y que registrar un peso anterior conserva el más reciente. La silueta es ilustrativa.
- Revisar el resumen con 14 y 18 repeticiones al mismo peso. La fórmula amortigua la contribución a partir de 12. El CSV distingue el esfuerzo estimado y el tipo de sesión. Los turnos opcionales quedan fuera del porcentaje de adherencia.
- Tras una nueva versión, cerrar todas las pestañas y volver a abrir con conexión. Cargar Hoy, desconectar la red y recargar. Comprobar tema, turno, registro y sincronización al recuperar la red. El servidor de desarrollo usa .next-dev y la compilación usa .next.

## Entrenador adaptativo · verificaciones

- Registra un chequeo antes de la primera serie y edítalo. Las propuestas parten del cálculo original. Si hay cansancio, baja energía, menos de seis horas de sueño o molestias moderadas, se suspende la subida prevista de peso y la serie adicional por estancamiento. Un buen día permite sugerir el máximo de repeticiones dentro del rango con buena técnica. El ajuste inicial es temporal.
- Comprueba una descarga programada y otra automática. El Excel ya prescribe las series y la reserva de sus semanas suaves. El motor aplica un punto adicional de reserva en las automáticas. La semana suave no debe disparar otra descarga por sí misma.
- Corrige la última serie cerrada y verifica que quede una muestra por turno. Comprueba que los dos turnos del mismo día conserven sus marcas y que un registro anterior no reemplace el más reciente. Una carga sin confirmar en un turno sin celular cuenta para asistencia y volumen, queda identificada en el CSV y se excluye del aprendizaje de fuerza.
- El calentamiento comparte la plantilla por turno entre dispositivos al sincronizar. Cada día y ciclo distingue omitir de completar. No suma series efectivas. Sin red se usa la copia en este dispositivo y la cola de esa cuenta.
- El reloj usa hasta doce intervalos por ejercicio. Tras cinco muestras válidas de 30 a 600 segundos, el cálculo descuenta 45 segundos estimados de ejecución y limita el ajuste normal a 15 segundos. En compuestos con recuperación baja añade entre 20 y 30 segundos al descanso prescrito. No hay lectura de sensores.
- En definición, la alerta de rendimiento exige una pérdida semanal superior al 0,8 % y descensos sucesivos en un ejercicio compuesto o prioritario de las últimas cuatro semanas. Descarta registros tardíos sin celular, descargas y cierres pendientes.
- No hay migración SQL. Las preferencias y los nuevos campos son opcionales en los objetos existentes. Los registros antiguos se conservan.

## Rachas en hipertrofia

- Con cuatro días de entrenamiento consecutivos y favorables en los diez días previos, el chequeo positivo de hoy permite proponer una repetición adicional al avance normal. Los descansos no interrumpen la racha. AM y PM cuentan como un solo día. Un cierre parcial, retroactivo, de descarga o sin chequeo interrumpe la racha.
- Solo se aplica a un ejercicio normal sin ajustes de series o rango, con al menos dos series al peso previsto, todas por encima de la meta, uniformes, con técnica de 4 o más, sin dolor ni caída, y con reserva suficiente. Se respeta el máximo de repeticiones y la regla de subida de peso habitual. Las metas congeladas se conservan.
- El registro de los últimos 24 turnos se construye desde los nuevos cierres. Corregir sustituye la entrada anterior. Cambiar de ciclo u objetivo reinicia la racha y conserva la memoria de fuerza. Son criterios configurados en el motor, sin estimaciones de probabilidad.

## Progresión al completar el rango, sustituciones y reloj

- Con dos sesiones comparables al tope o un incremento de al menos 5 kg, el motor compara la estimación de fuerza de la serie más baja con la necesaria para un solo escalón. Admite hasta un punto menos de reserva inferida si queda margen, nunca rebaja una reserva declarada. Si el salto aún es grande, propone una repetición extra cada vez, hasta dos. Si sigue sin alcanzar, mantiene el peso y sugiere revisar el incremento. Se excluyen las técnicas especiales de esta extensión.
- Solo un aumento real de series inicia los 14 días de espera. Se mantienen los filtros de fatiga, objetivo, técnica y volumen. Al alcanzar el tope se prioriza resolver la progresión antes de añadir series.
- En series normales ya sincronizadas, Máquina ocupada permite cambiar lo que falta del turno. El bloque anterior sigue disponible en completados. Ambos pesos se registran por separado y ninguna fracción equivale a una sesión completa del ejercicio. Se pueden corregir las series. Al deshacer una del bloque anterior queda una más disponible en la máquina actual.
- La app autenticada puede reenviar un registro del reloj mediante PATCH a /api/watch con la cuenta activa en x-gym-account y el cuerpo de la acción set de /api/session. Son obligatorios date, day_key, run_id y set. Mantener set.id, ex_id y set_idx en reintentos y correcciones. El reloj no puede cerrar el turno ni cambiar el plan por esta ruta. No hay conexión directa a un dispositivo físico.
