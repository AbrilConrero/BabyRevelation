# El bebé de Daniela y Luciano

Invitación y predicciones en React + TypeScript + Vite, API Express + TypeScript y PostgreSQL persistente. Interfaz en español rioplatense, diseño para celular y actualizaciones con Server-Sent Events, con consultas cada 10 segundos como respaldo.

## Requisitos y arranque

Node.js 22 o posterior, npm y PostgreSQL 17 (o Docker Desktop con el motor iniciado). En PowerShell usá `npm.cmd` si la política de ejecución impide ejecutar `npm.ps1`.

```powershell
npm.cmd install
Copy-Item .env.example .env
docker compose up -d
npm.cmd run migrate
npm.cmd run admin:create:dev
npm.cmd run dev
```

Abrí http://localhost:5173. Panel: http://localhost:5173/admin/login. `admin:create` pide usuario y contraseña de 12 a 72 caracteres; repetilo para crear una cuenta para cada padre. No hay credenciales predeterminadas. La contraseña se muestra durante el ingreso por terminal: ejecutá el comando en una terminal privada. Se almacena únicamente su hash bcrypt de costo 12.

Si ya tenés PostgreSQL, omití Docker y configurá `DATABASE_URL` con una base vacía. Las migraciones se ejecutan explícitamente, una vez por versión. El volumen `baby_data` conserva los datos al reiniciar el contenedor.

## Configuración

`.env.example` contiene valores de desarrollo, sin secretos de producción. `INITIAL_SCHEDULE=2026-12-20T19:00` configura el ejemplo del **20 de diciembre de 2026 a las 19:00 de Argentina** (22:00 UTC), solo al aplicar la primera migración. Dejá el valor vacío antes de migrar para empezar sin fecha. Después se administra desde el panel. Las fechas del panel se interpretan con `America/Argentina/Buenos_Aires`, se almacenan en `timestamptz` y se presentan en hora argentina.

En desarrollo usá `http://localhost:5173`. Vite reenvía `/api` a la dirección y puerto configurados con `HOST` y `PORT` en `.env` (por defecto `127.0.0.1:3001`). Reiniciá `npm run dev` después de cambiar esas variables. Para acceder desde un celular en la misma red, usá `npm run host` y abrí la IP local de la computadora con puerto `5173`. El firewall debe permitir las conexiones entrantes a ese puerto.

## Probar el evento en local

1. Entrá al panel, guardá una fecha unos minutos en el futuro y guardá un resultado real. Son dos acciones separadas. Podés corregir ambos mientras sus condiciones lo permitan.
2. Abrí la portada en dos ventanas y también con un ancho de 390 px. Comprobá la cuenta regresiva y el formulario. Votá con nombre y apellido, con/sin mensaje; corregí desde la confirmación. Activá anonimato después de escribir un nombre y verificá en el panel que figura «Anónimo».
3. Cada navegador/perfil tiene su propio voto; las ventanas del mismo perfil comparten el identificador. Usá perfiles distintos o una ventana privada para representar otra persona, incluso si tiene el mismo nombre.
4. Al llegar la hora, ambas portadas muestran la sala de espera y el servidor rechaza votos nuevos y correcciones. Esperá varios minutos: **no se publica automáticamente**.
5. En el panel, pulsá «Revelar ahora». El diálogo muestra el resultado guardado. Cancelá para mantenerlo privado o confirmá para publicarlo. Las dos portadas deben actualizarse sin recargar. Una tercera ventana abierta después debe mostrarlo directamente.
6. Desactivá temporalmente la conexión SSE desde las herramientas de red: el respaldo obtiene cambios en un máximo aproximado de 10 segundos. La reconexión SSE consulta un estado nuevo. Verificá también la preferencia de movimiento reducido del sistema.

El horario del servidor es la autoridad. La cuenta regresiva estima su reloj con el estado recibido; al vencer pide confirmación al backend. La publicación es irreversible en la aplicación. Para repetir ensayos usá una base de desarrollo nueva; no borres datos de producción.

## Pruebas y compilación

```powershell
npm.cmd test
npm.cmd run build
```

Las pruebas predeterminadas usan `pg-mem` para ejecutar la API contra tablas SQL en memoria: validación, votos anónimos/con nombre, mensajes, correcciones, reintentos, privacidad, horarios, sesiones y publicación. **El emulador no verifica los bloqueos ni la concurrencia real de PostgreSQL.** El caso de publicación simultánea se omite sin `TEST_DATABASE_URL`.

Para verificar también los bloqueos contra PostgreSQL, creá una base **exclusiva de pruebas**, por ejemplo `revelacion_test`:

```powershell
$env:TEST_DATABASE_URL='postgres://revelacion:localdev@localhost:5432/revelacion_test'
npm.cmd test
Remove-Item Env:TEST_DATABASE_URL
```

La suite crea las tablas y **borra votos y cuentas de esa base**. Nunca uses la base del evento real.

También hay una prueba de interfaz que usa Chrome instalado y una base SQL efímera en memoria:

```powershell
npm.cmd run build
npm.cmd run test:browser
```

Comprueba el formulario a 390 px, voto anónimo, corrección, acceso al panel, guardado privado, cancelación y confirmación del diálogo, dos pestañas en espera, revelación en vivo, ingreso posterior y movimiento reducido. Guarda capturas de escritorio y celular en `.qa/`. Usa los puertos locales 4179 y 9224 y un perfil de navegador exclusivo en `.qa/chrome-profile`; cierra el navegador al terminar. La ruta predeterminada es Chrome en Windows; para otro sistema o instalación configurá `CHROME_PATH`. El navegador de pruebas se ejecuta en modo headless con `--no-sandbox` para este entorno restringido y navega únicamente la aplicación local. Esta prueba no reemplaza la prueba de concurrencia con PostgreSQL real.

## Revelación animada

La confirmación del panel inicia una secuencia de 11,5 segundos: cuenta regresiva neutra (3 s), explosión central y lateral (1 s), aparición del resultado (2 s) y celebración con globos, corazones y confeti (5,5 s). Después queda visible el resultado, las felicitaciones y, si el invitado guardó una predicción, su acierto o sorpresa. La pantalla lleva automáticamente al visitante a la revelación sin pedirle que busque el resultado.

`src/reveal/RevealExperience.tsx` compone la experiencia; `useRevealSequence.ts` coordina las etapas; `sequence.ts` centraliza tiempos, colores y ráfagas; `RevealDecorations.tsx` contiene los SVG; `reveal.css` define las transiciones y `src/Confetti.tsx` dibuja las partículas en Canvas. No se agregaron dependencias: se evaluaron [Motion](https://motion.dev/), [Canvas Confetti](https://github.com/catdad/canvas-confetti) y [Lottie React](https://lottiereact.com/), y se reutilizaron Canvas, SVG y CSS existentes.

La sincronización usa los campos existentes `publishedAt` y `serverNow`, SSE y el respaldo de consultas cada 10 segundos. Se estima el desfase del reloj con el punto medio del tiempo de ida y vuelta de la consulta. Las etapas se calculan desde la fecha de publicación; duplicar una señal no reinicia la secuencia y una reconexión se incorpora a la etapa actual. Una visita posterior a los 11,5 segundos muestra directamente el resultado. El contrato de la API no cambió: el sexo se envía solo después de que los padres autorizan su publicación; durante la cuenta regresiva visual el resultado ya está autorizado, pero se mantiene oculto en la presentación.

Con movimiento reducido se muestra inmediatamente el resultado autorizado, sin ráfagas, globos ni cuenta regresiva animada. Los elementos decorativos no capturan clics; el resultado recibe foco y se anuncia a lectores de pantalla. Los temporizadores y Canvas se limpian al desmontar, y el número de partículas se reduce en celulares.

### Demo local

Con `npm run dev`, abrí **http://localhost:5173/demo/revelacion**. Los controles permiten elegir nena/nene, predicción acertada/incorrecta/ausente, movimiento reducido, reiniciar y saltar a cada etapa. La demo utiliza datos locales, no consulta la API y se excluye del JavaScript de producción.

### Validación y límites

```powershell
npm.cmd run build
npm.cmd run test:reveal
npm.cmd run test:reveal:browser
```

Estas pruebas no necesitan MySQL: comprueban los tiempos, la privacidad del estado público y la interfaz compilada con una API simulada. La prueba de navegador usa Chrome, admite `CHROME_PATH` y guarda capturas en `.qa/`. Comprueba los gráficos públicos y administrativos (sin votos, empate, unanimidad, correcciones y actualizaciones por SSE y consultas de respaldo), celulares, escritorio, horizontal, relojes desfasados, señales duplicadas, reconexión, ingreso tardío, predicciones, movimiento reducido y aislamiento de la demo. `npx tsx --test tests/public-state.test.ts` verifica además el contrato HTTP público con una base simulada. La suite de integración existente sigue requiriendo `TEST_DATABASE_URL` con una base MySQL exclusiva de pruebas.

La sincronización depende de la latencia y del refresco disponible: sin SSE, el respaldo puede detectar la publicación hasta 10 segundos más tarde y saltará las etapas que ya transcurrieron. No se garantiza simultaneidad al milisegundo. Una mejora futura para conexiones lentas sería acordar un inicio unos segundos después de la confirmación con el servidor; eso requeriría ampliar el protocolo y posponer también la entrega del resultado.

## Producción

### Despliegue en Coolify

Seleccioná el repositorio y el método de compilación **Dockerfile**, con puerto expuesto `3001`. La imagen compila el frontend y el backend y escucha en `0.0.0.0`; configurá en Coolify `DATABASE_URL=mysql://usuario:contraseña@servidor:3306/revelacion` y, opcionalmente, `INITIAL_SCHEDULE`. La base MySQL debe existir y ser accesible desde el contenedor: `localhost` dentro del contenedor apunta al propio contenedor, no a tu computadora ni al servidor anfitrión. Si MySQL está en tu red local, el servidor de Coolify debe poder alcanzarlo.

El contenedor ejecuta `node dist-server/migrate.js` antes de iniciar la API. `npm start` también aplica las migraciones pendientes antes de arrancar. La tabla `migrations` registra las versiones aplicadas, por lo que los reinicios conservan los datos y no vuelven a aplicar la migración inicial. Si falla la conexión o la migración, la API no arranca y el error queda en los logs del despliegue. Las migraciones se ejecutan al iniciar el contenedor, cuando `DATABASE_URL` está disponible, y no durante la compilación de la imagen.

Para aplicar este cambio en Coolify, reconstruí y redesplegá la aplicación. Dejá vacío cualquier comando de inicio personalizado para que se use el `CMD` del Dockerfile. En los logs debe aparecer `Migraciones aplicadas.` antes de `API lista`. En MySQL podés verificar con `SHOW TABLES;`: deben existir `migrations`, `event`, `votes`, `admins` y `sessions`. Para aplicar la migración manualmente en un contenedor existente, ejecutá `node dist-server/migrate.js` desde su terminal.

Creá luego un administrador con `npm run admin:create` (equivalente a `node dist-server/create-admin.js`) desde una terminal interactiva del contenedor; la contraseña se mostrará al escribirla. Este comando usa el backend compilado y funciona con las dependencias de producción. En desarrollo, antes de compilar, usá `npm run admin:create:dev` para ejecutar el código TypeScript.


```powershell
npm.cmd run build
# Configurá DATABASE_URL y NODE_ENV=production
npm.cmd run migrate
npm.cmd run admin:create
npm.cmd start
```

El servidor entrega `dist/` y la API en el mismo origen. Configurá HTTPS en el proxy y permití conexiones SSE sin buffering ni compresión del stream. En producción las cookies son `Secure`, `HttpOnly`, `SameSite=Strict`, con vencimiento de 12 horas y sesiones persistidas como hashes. El cliente nunca almacena credenciales administrativas. La API acepta solicitudes de cualquier origen, incluidas solicitudes con credenciales; restringí el acceso antes de exponerla públicamente. El login limita intentos y los votos limitan solicitudes por IP.

Esta entrega está pensada para **una instancia Node**: el aviso SSE se distribuye en memoria; PostgreSQL persiste todos los datos y coordina los bloqueos. Con varias instancias, el respaldo periódico sigue actualizando los visitantes, pero para SSE inmediato entre instancias agregá un bus compartido (`LISTEN/NOTIFY` o equivalente). Detrás de un proxy, configurá `trust proxy` solo para los saltos conocidos si necesitás límites por IP de visitante.

## Decisiones de integridad y privacidad

- Un token aleatorio de 256 bits vive en `localStorage`. El servidor guarda su SHA-256 y verifica su posesión para recuperar/corregir solo ese voto. Conservar el token antes del envío permite reintentos idempotentes. Borrar el almacenamiento pierde esa capacidad. No se impone unicidad por nombre ni se intenta identificar personas sin cuenta.
- El anonimato fuerza `name=NULL` en el servidor, incluso si la solicitud incluye un nombre. React representa los mensajes como texto, sin insertar HTML.
- Cada escritura de voto, cambio de fecha, guardado de resultado y publicación bloquea la misma fila del evento en una transacción. El servidor comprueba el horario después de obtener el bloqueo. Dos publicaciones simultáneas producen un éxito y un conflicto.
- El endpoint público expone estado, fecha programada, fecha de publicación, total general, recuentos por opción (`voteCounts.girl` y `voteCounts.boy`) y reloj. La página pública y el panel muestran un gráfico con cantidades y porcentajes, actualizado por SSE y consultas de respaldo cada 10 segundos. Los recuentos incluyen votos anónimos y reflejan las correcciones. Los nombres y mensajes siguen siendo privados. El campo `result` se agrega únicamente si ya se publicó. SSE emite solo una señal vacía; nunca nombres, mensajes ni el resultado privado.
- La confirmación envía el resultado que se mostró en el diálogo. Si otro administrador lo cambió, el servidor rechaza la publicación hasta revisarlo nuevamente.

Las ilustraciones originales se construyen en SVG en `src/Art.tsx`. Las fuentes DM Sans y Fraunces se sirven localmente desde `public/fonts`, con sus licencias OFL incluidas y tipografías de respaldo. La interfaz no depende de solicitudes a Google. No se requiere generación de imágenes ni servicios de pago. Esta entrega es local; no se desplegó ni se crearon cuentas en servicios externos.
