# GYM · Compañeros del reloj

La web conserva la autoridad sobre el plan. Solo las series confirmadas y aceptadas por el servidor participan en el cierre. Los relojes envían series al móvil por WatchConnectivity o por mensajes dirigidos de Wear OS. El móvil usa la sesión iniciada en Hoy. Las credenciales de Supabase nunca se copian al reloj.

## Preparar las aplicaciones

Desde esta carpeta, con Node 24 y npm, ejecuta `npm ci`. La URL en `capacitor.config.json` debe ser la web HTTPS de confianza del propietario. La página abierta allí tiene acceso al puente. El alojamiento de la web por sí solo no instala aplicaciones nativas.

* **Android** · Ejecuta `npm run android` una vez y abre la carpeta android en Android Studio. El proyecto contiene los módulos app y wear. Usa el SDK 37, firma ambos con la misma clave e instala uno en cada dispositivo. El enlace se suspende si hay más de un nodo conectado.
* **iOS** · En macOS ejecuta `npm run ios` una vez. Abre ios/App/App.xcodeproj en Xcode y configura el mismo equipo de firma en App y GYMWatch. Verifica la capacidad HealthKit en el reloj, el identificador de la app compañera y la inclusión de GYMWatch en Embed Watch Content. El botón Leer pulso solicita acceso de lectura a las muestras disponibles. No inicia una segunda sesión de actividad.
* Para regenerar los cambios del puente sin repetir cap add, usa `node integrate.mjs ios` o `node integrate.mjs android`. Edita los archivos fuente de esta carpeta. Los proyectos generados se ignoran en Git.

## Funcionamiento y límites

* Abre Hoy en el móvil y el compañero en el reloj. La pantalla del reloj restablece su último turno y sus registros pendientes. El modo manual exige pulsar Sincronizar. El teléfono necesita la aplicación en primer plano para enviar a la API. El reloj conserva una copia hasta ver la serie en el estado del servidor. Los rechazos quedan para revisión en el móvil.
* El reloj identifica el turno por cuenta, ciclo, fecha y jornada. La revisión se asigna en el servidor. La cola reintenta con el mismo identificador y el teléfono indica qué falta sincronizar. No cierres ni cambies de cuenta con pendientes en el reloj. Un dispositivo compartido puede mostrar localmente la última tarjeta guardada sin conexión.
* Garmin y COROS usan archivos FIT compatibles. Intervals.icu usa exportación de texto. Los dispositivos que exponen el servicio Bluetooth de frecuencia cardíaca pueden aportar pulso desde navegadores compatibles. Esto no equivale a una app nativa para Huawei ni a sincronización con la nube del fabricante.

## Prueba de aceptación en cada pareja física

1. Con un turno de prueba, verifica 2,5 kg, los botones anterior y siguiente, y los topes de series.
2. Desconecta Bluetooth y la red. Registra dos series, reinicia el reloj y comprueba que siguen pendientes. Abre Hoy, reconecta y verifica los identificadores y la hora en el móvil.
3. Corrige la carga, deshaz la última serie y reenvía el evento original. Debe quedar la corrección y una sola serie. El cierre debe actualizar la fuerza una sola vez.
4. Prueba dos turnos el mismo día, cambia de cuenta y verifica el modo manual. Comprueba el final del descanso en ambos dispositivos. Verifica el comportamiento sin permiso de pulso y con permisos revocados.
5. Verifica el límite máximo de cada transporte con el plan más largo. Si la tarjeta excede el límite, la web debe mantenerla local y mostrar el aviso de enlace.
