# apps/api

Back de Cauce: cargas de CSV o XLSX con limpieza y reporte de calidad, versiones e historial, roles y sesión, cálculo
oficial con `@cauce/motor`, plan y aprobación, alertas por lluvia, notificaciones, auditoría y redacción con IA local
(QVAC).

Stack: Node 24, TypeScript, NestJS 12 (sobre Express), TypeORM 1.1 y Postgres con PostGIS. Rutas y tipos en
`@cauce/contrato`.

## Correr en local

```bash
npm install
npm run dev:api      # API en http://127.0.0.1:8787/api/v1 (almacén en memoria)
npm test             # incluye los tests de la API (apps/api/test)
```

- Estado: `GET /api/v1/salud`.
- Documentación OpenAPI: `http://127.0.0.1:8787/api/v1/docs` (JSON en `/api/v1/docs.json`).
- El front en modo real (`VITE_API=real`) llega a la API por el proxy de Vite.
- Al arrancar con el almacén vacío se carga el sample del reto (`data/sample`) con la misma limpieza que una carga subida.

Con todo el stack (nginx, API y Postgres con PostGIS) ver [infra/README.md](../../infra/README.md).

## Usuarios de prueba

| Usuario | Correo | Rol |
| --- | --- | --- |
| `planeacion` | `planeacion@cauce.example` | Planeación |
| `campo` | `campo@cauce.example` | Funcionario de campo |
| `datos` | `datos@cauce.example` | Administrador de datos |

La clave de los tres es `CLAVE_DEMO` (por defecto `cauce-demo`). Son cuentas de demostración: nunca una clave real.
Las cuentas viven en el proceso, así que los cambios de perfil y de clave se pierden al reiniciar.

## Superadministrador y gestores

El superadministrador entra a todas las rutas y es el único que crea las cuentas de los gestores. Sale de
`SUPERADMIN_CORREO` y `SUPERADMIN_CLAVE` (van las dos o ninguna; ingresa con ese correo o con el usuario `superadmin`).
Sin ellas, en desarrollo hay uno de prueba (`superadmin`, `superadmin@cauce.example`, clave `CLAVE_DEMO`) y en
producción no hay ninguno: una cuenta que crea cuentas no puede tener una clave conocida.

**Verificación en dos pasos (#75).** El superadministrador, además de la clave, usa un código de una app de
autenticación (TOTP, RFC 6238: SHA-1, 6 dígitos, 30 segundos; Google Authenticator, Microsoft Authenticator…).
- `POST /auth/login` no le entrega la sesión, sino un desafío (`segundo_factor`, `desafio`), que vence a los 5 minutos,
  sirve una vez y no da acceso a nada más.
- La primera vez es `"configurar"` y trae `otpauth_uri` para el QR. `POST /auth/segundo-factor/configurar` con
  `desafio`, `codigo` y `nueva` comprueba el código, guarda el secreto, cambia la clave temporal del `.env` por la
  definitiva (tiene que ser distinta) y abre la sesión.
- Las siguientes es `"verificar"`: `POST /auth/segundo-factor` con `desafio` y `codigo`.
- 5 códigos equivocados anulan el desafío, y un código ya usado no vuelve a servir.
- El superadministrador no recupera la clave por correo: abriría la sesión sin el segundo paso. Recupera el acceso desde
  la configuración del servidor.
- El secreto vive en memoria, como las cuentas: al reiniciar la API se configura de nuevo con la clave del `.env`.

- `POST /usuarios` con `nombre`, `correo` y `rol` (`planeacion`, `campo` o `admin_datos`) crea la cuenta sin clave y
  manda al correo, por Brevo, un enlace `URL_WEB/#/invitacion/<token>`. Si el correo no sale, la cuenta no queda creada.
- El token son 32 bytes al azar; se guarda solo su huella (SHA-256), vence a las 48 horas y sirve una sola vez. Va
  después del `#`, así que no llega al servidor web ni a sus registros.
- `POST /auth/invitacion` (sin sesión) dice de quién es la invitación; `POST /auth/invitacion/aceptar` recibe el token
  y la clave nueva, activa la cuenta y abre la sesión. Las dos tienen límite de intentos por dirección IP.
- Mientras no elija su clave, la cuenta no ingresa ni puede pedir un código de recuperación.
- `POST /usuarios/:id/invitacion` manda un enlace nuevo (no antes de un minuto) y anula el anterior.
- `GET /usuarios` lista las cuentas con su `estado` (`invitado`, `activo` o `desactivada`) y hasta cuándo sirve el enlace.
- `PATCH /usuarios/:id` con `rol` cambia el rol de un gestor: vale desde su siguiente llamada. `POST /usuarios/:id/desactivar`
  le quita el acceso (no ingresa ni recupera la clave, su enlace pendiente se anula y sus sesiones dejan de valer) y
  `POST /usuarios/:id/reactivar` se lo devuelve. Ninguna de las tres sobre otro superadministrador ni sobre la propia cuenta (403).
- Invitar, reenviar y activar quedan en la auditoría (acción `cuenta`), sin el token.
- Sin Brevo, en desarrollo el enlace sale en el log de la API (para probar en local); en producción `POST /usuarios`
  responde 503 y no crea nada.
- Las cuentas creadas y las invitaciones viven en el proceso, como las de prueba: se pierden al reiniciar la API.

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8787/api/v1/auth/login -H "Content-Type: application/json" -d '{"usuario":"superadmin","clave":"cauce-demo"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")
curl -X POST http://127.0.0.1:8787/api/v1/usuarios -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"nombre":"Ana Ruiz","correo":"ana@ejemplo.test","rol":"campo"}'
```

Cómo se cuidan las claves:

- Nunca se guarda una clave ni un código en claro: solo su huella con scrypt y una sal aleatoria propia de cada cuenta.
- Al ingresar, el mismo error para usuario o clave mal, y la comparación tarda lo mismo acierte o no.
- Límite de intentos por dirección IP: `LIMITE_INGRESOS_POR_MINUTO` (10) y `LIMITE_RECUPERACION` (5 pedidos de código
  cada 10 minutos). Detrás de nginx la dirección sale de `X-Forwarded-For`.
- Clave olvidada: `POST /auth/recuperar` manda un código de 6 dígitos al correo de la cuenta por Brevo y responde 204
  exista o no la cuenta. El código vence a los 10 minutos, admite 5 intentos y no se manda otro antes de un minuto.
  `POST /auth/recuperar/confirmar` cambia la clave y abre la sesión. Sin Brevo, en desarrollo el código sale en el log
  de la API (para probar en local); en producción no sale en ningún lado.
- El correo del código (`src/auth/correo-recuperacion.ts`) lleva HTML con los colores de la app y texto plano. El código
  va en el asunto y en la primera frase ("Tu código de verificación de Cauce es 123456") para que Gmail en el celular
  ofrezca copiarlo desde la notificación. El logo es `infra/correo/logo.png`, que nginx sirve en
  `<URL_WEB>/correo/logo.png`. Si `URL_WEB` es localhost o una IP local, la marca va sin imagen (Gmail no puede pedirla).

```bash
curl -X POST http://127.0.0.1:8787/api/v1/auth/login -H "Content-Type: application/json" -d '{"usuario":"planeacion","clave":"cauce-demo"}'
```

El token va en `Authorization: Bearer <token>` y dura 8 horas.

## Rutas

| Grupo | Rutas |
| --- | --- |
| Sesión | `POST /auth/login`, `GET` y `PATCH /auth/yo`, `PUT` y `DELETE /auth/yo/foto`, `POST /auth/yo/clave`, `POST /auth/recuperar` y `POST /auth/recuperar/confirmar` (sin sesión) |
| Gestores | `GET /usuarios`, `POST /usuarios`, `POST /usuarios/:id/invitacion`, `PATCH /usuarios/:id`, `POST /usuarios/:id/desactivar`, `POST /usuarios/:id/reactivar` (superadministrador); `POST /auth/invitacion` y `POST /auth/invitacion/aceptar` (sin sesión) |
| Cargas | `POST /cargas` (multipart: `archivo`, `conjunto`, `modo`), `GET /cargas`, `GET /cargas/:id`, `GET /cargas/diferencia`, `POST /cargas/:id/usar` |
| Datos | `GET /zonas`, `GET /inmuebles`, `GET /inmuebles/:id`, `GET /eventos`, `GET /costos` |
| Modelo | `GET` y `PUT /modelo/parametros`, `GET /resultados`, `GET /resultados.csv`, `GET /indicadores` |
| Simulación | `POST /simulacion` (pesos, cortes, presupuesto y filtros → indicadores, plan y después, solo agregados) |
| Planes | `POST /planes/simular`, `POST /planes`, `GET /planes`, `GET /planes/:id`, `POST /planes/:id/aprobar` |
| Auditoría | `GET /auditoria` |
| Pública | `GET /publico/zonas`, `GET /publico/zonas.geojson` (sin sesión, solo agregados por zona) |
| Lluvia | `GET /lluvia/estaciones`, `GET /lluvia` (`id_estacion`, `desde` y `hasta` opcionales) |
| Alertas | `GET /alertas` (también sin sesión: no trae datos de personas) |
| Notificaciones | `GET /notificaciones`, `POST /notificaciones`, `POST /notificaciones/:id/aprobar`, `POST /notificaciones/:id/descartar` |
| Fichas para la familia | `POST /fichas` (planeación y campo), `GET /fichas/:codigo` (sin sesión) |
| Visitas de campo | `GET /visitas` (`funcionario` opcional), `POST /visitas` (campo) |
| Agenda de visitas | `GET /visitas/agenda` (`funcionario` opcional), `POST /visitas/agenda`, `DELETE /visitas/agenda/:id` (campo y planeación) |
| IA | `POST /ia/redactar` (`tipo`: `zona` o `mensaje`; `id`; `canal` opcional), `POST /ia/preguntar` (`pregunta`, `historial` y `vista`), `GET /ia/estado` (modelo del servidor de QVAC y tokens y tiempos de la última respuesta) |

Versión en uso: una carga lista queda como la vigente de su conjunto apenas se sube. `POST /cargas/:id/usar`
(planeación y administración de datos) vuelve a una versión anterior lista del mismo conjunto, responde 409 si tiene
errores o ya está en uso y lo registra en la auditoría (`uso_carga`). Los resultados y el plan se recalculan solos: el
modelo guarda sus cálculos por las versiones vigentes. `GET /cargas` marca la vigente de cada conjunto con `vigente: true`.

Quién puede usar cada ruta no se decide aquí: lo dice `RUTAS` en `@cauce/contrato`. Un guardia global lo lee; una ruta
que no está en el contrato queda solo para funcionarios, salvo que se marque con `@Publica()`.

## Cómo está armado

```
src/main.ts              arranque
src/app.ts               arma la aplicación (prefijo, errores, OpenAPI); la usan el arranque y los tests
src/config.ts            variables de entorno (forma en config.tipos.ts)
src/core/                configuración y almacén, disponibles en todos los módulos
src/database/            interfaz Almacen y sus dos implementaciones: memoria y postgres/
src/cleaning/            lectura de CSV, XLSX y GeoJSON; la limpieza es la compartida con el front
src/auth/                ingreso, perfil y guardia de roles
src/uploads/             cargas por conjunto, versiones y reporte de calidad
src/model/               puntajes, niveles e indicadores con @cauce/motor
src/plans/               planes por zona con @cauce/motor: simular, guardar como borrador y aprobar
src/audit/               quién hizo qué: cargas, cambios de pesos, planes y avisos
src/data/                zonas, inmuebles, eventos y costos vigentes
src/public/              vista pública agregada
src/rain/                estaciones y lluvia horaria del sample
src/alerts/              alertas: la lluvia que pasa el umbral de cada zona
src/notifications/       bandeja de avisos: borradores, aprobación, descarte y envío por canal
src/sheets/              fichas para la familia: código público por vivienda y ficha sin datos del hogar
src/visits/              visitas de campo
src/ai/                  QVAC: redacción (hechos del motor, plantillas) y asistente (herramientas de consulta), con revisión de cifras
src/health/              estado de la API
src/common/              formato de errores
test/                    tests con Vitest y supertest (test/ayudas.ts arma una API con sesión por rol)
```

- Las carpetas van en inglés (los iconos de los editores las reconocen); el código, los nombres de archivo y los
  campos siguen en español.
- Cada módulo tiene su `controller` (HTTP), su `service` (caso de uso) y sus tipos en `<módulo>.tipos.ts`.
- El código corre con `tsx`, sin paso de compilación, igual que el resto del monorepo. Por eso la inyección de
  dependencias es siempre explícita: `constructor(@Inject(Servicio) private readonly servicio: Servicio)`.
- Los errores salen como `{ "error": "mensaje en español" }`. Para un error propio se lanza `ErrorApi(estado, mensaje)`.
- El cálculo no se reimplementa: sale de `@cauce/motor`. Se recalcula solo cuando cambia una versión o los pesos.
- La limpieza es la de `apps/web/src/carga` (la misma del modo mock). Encima, el servidor enmascara cualquier teléfono
  completo y descarta geometrías de zona mal formadas (`src/cleaning/resguardo.ts`).

## Planes y auditoría

- `POST /planes/simular` calcula el plan sin guardarlo. Todo el cuerpo es opcional: sin `presupuesto_cop` se usan los
  $10.000 M por defecto; sin `modelo`, los pesos guardados; sin `efectos`, los del motor. Con otros pesos, los
  resultados se reponderan con los mismos factores, sin cambiar los guardados.
- `POST /planes` hace lo mismo y lo guarda como borrador (`plan-001`, `plan-002`…). `POST /planes/:id/aprobar` lo
  aprueba tal como quedó: no se recalcula, y un plan aprobado no se vuelve a aprobar.
- Con el sample y los pesos por defecto, el plan parte de 109 inmuebles críticos; con presupuesto de sobra bajan todos.
- La auditoría registra cada carga (la inicial, a nombre de `sistema`), cada cambio de pesos y cada plan guardado o
  aprobado, con quién y cuándo. El detalle nunca lleva datos de hogares.

## Alertas y avisos

- `GET /alertas` reproduce la lluvia horaria del sample y deja una alerta por zona cuya estación pasó su umbral, con
  la lectura más alta. Con el sample son 10 zonas. La vista pública marca esas zonas con `alerta_activa`.
- Los avisos son semiautomáticos: cada alerta deja un borrador por WhatsApp, el canal que prefiere más de la mitad de
  los hogares, con el texto largo de la plantilla (estación, lluvia medida y umbral), y nada sale hasta que planeación
  lo aprueba. Al aprobar se puede corregir el texto; queda quién y cuándo. Un borrador descartado sale de la bandeja
  pero no se borra.
- Un aviso a hogares lo crea planeación para una zona y un canal; el servidor elige los hogares que aceptaron avisos
  (`acepta_notificaciones`) y prefieren ese canal. El navegador nunca recibe la lista de hogares.
- Envío: Telegram, WhatsApp (Cloud API de Meta) y correo (Brevo) salen de verdad si están configurados, y solo los
  avisos a toda la zona, hacia un grupo, unos números de prueba y un buzón de prueba. SMS, llamada y todo aviso a un
  hogar quedan simulados: los datos son sintéticos y no hay teléfonos reales. Si Telegram, Meta o Brevo fallan, el aviso
  queda como `fallida`.
- WhatsApp va como texto libre con el asunto en negrita. Meta solo lo entrega a un número que le escribió al de Cauce en
  las últimas 24 horas: antes de la demo, cada teléfono de prueba manda «hola» al número de prueba. `enviada` quiere
  decir que Meta aceptó el mensaje para al menos un número.
- La detección de alertas, las plantillas y la elección de hogares son las de `apps/web/src/avisos` (las mismas del
  modo mock).

## Fichas y visitas

- `POST /fichas` entrega el código público de una vivienda, para el enlace y el QR; la misma vivienda devuelve
  siempre el mismo código. El código sale al azar (10 caracteres), sin relación con el id: quien lo tiene ve la
  dirección y el riesgo de esa vivienda, así que no debe poder deducirse.
- `GET /fichas/:codigo` se abre sin cuenta y arma la ficha con los datos vigentes y la misma función del front
  (`apps/web/src/ficha`): dirección, nivel, razones (solo de la amenaza y la vulnerabilidad física), qué hacer y líneas
  de emergencia. Nada del hogar. La medida es la del último plan aprobado; sin plan aprobado, no se anuncia ninguna.
- `POST /visitas` registra la visita a nombre de quien tiene la sesión. El estado observado queda como registro y no
  cambia el puntaje hasta una nueva carga de inmuebles. En la auditoría no van las observaciones, que son texto libre.
- **Agenda de visitas.** `POST /visitas/agenda` programa un inmueble para un día (de hoy hasta 60 días adelante, hora de
  Colombia). El funcionario de campo programa para sí; planeación indica el `funcionario`. Un inmueble no se programa dos
  veces para el mismo funcionario mientras esté pendiente. La programada se cumple sola: `GET /visitas/agenda` le pone el
  `id_visita` de la primera visita de ese funcionario a ese inmueble registrada después de programarla. Una pendiente se
  quita con `DELETE /visitas/agenda/:id` (el funcionario de campo, solo de su agenda); una hecha queda.
- **A qué ir primero** lo decide el motor (`priorizarVisitas`): construcciones nuevas sin visita técnica, luego estado o
  material sin dato (imputado), luego riesgo crítico o alto nunca visitado, y el resto de crítico y alto; dentro de cada
  grupo, por la posición del plan. `riesgoConVisita` da el riesgo de la vivienda con el estado observado: lo ve
  planeación, y el plan cambia cuando esos datos entran en una carga.

## Almacén

- `ALMACEN=memoria`: todo en el proceso. Para desarrollo y tests; se pierde al reiniciar.
- `ALMACEN=postgres`: TypeORM sobre Postgres con PostGIS. Tablas `cargas` (cada versión con su reporte y sus datos
  en JSONB; no se modifican ni se borran), `vigentes` (qué versión está en uso en cada conjunto) y `parametros_modelo`.
  Además, los puntos de cada versión de inmuebles y las
  geometrías de zonas quedan en `inmuebles_geo` y `zonas_geo` (EPSG:4326, índice GiST), listas para consultas
  espaciales o para abrirlas en QGIS.

En `src/database/postgres/`:

```
entidades.ts         entidades de TypeORM (EntitySchema; los tipos de cada fila en postgres.tipos.ts)
fuente.ts            DataSource: conexión, entidades y migraciones
migrations/          cambios al esquema; corren solos al arrancar, con un candado para un solo proceso a la vez
almacen.postgres.ts  la interfaz Almacen con repositorios de TypeORM
```

- Las entidades se declaran con `EntitySchema` y no con clases decoradas: `tsx` no emite los metadatos de tipos que
  piden los decoradores, y así los tipos del contrato no se redefinen como clases.
- Nunca se usa `synchronize`: un cambio en `entidades.ts` va con una migración nueva en `migrations/` (se agrega al
  final de `MIGRACIONES` en `fuente.ts`). El test del almacén falla si las entidades y la base no coinciden.
- Para generar el SQL de una migración, compara las entidades con una base al día:
  `driver.createSchemaBuilder().log()` devuelve las consultas que faltan, igual que `typeorm migration:generate`.

Los tests del almacén corren contra Postgres si existe `DATABASE_URL_PRUEBA`; si no, solo contra memoria.

## Variables de entorno

Secretos solo por variables de entorno (`.env`, nunca en el repo). `.env.example` lista los nombres.
`npm run dev:api` carga `apps/api/.env` si existe.

- `SECRETO_SESION`: firma de los tokens. Sin él se genera uno al arrancar y las sesiones se pierden al reiniciar.
- `CLAVE_DEMO`: clave de los usuarios de prueba.
- `SUPERADMIN_CORREO` y `SUPERADMIN_CLAVE`: la cuenta del superadministrador. `URL_WEB`: dirección de la web para los
  enlaces de invitación y, si es pública, el logo de los correos (por defecto `http://localhost:5173`).
- `ALMACEN` y `DATABASE_URL`: dónde se guardan los datos.
- `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`; `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` y `WHATSAPP_DESTINOS`
  (`WHATSAPP_API_VERSION` es opcional, `v23.0` por defecto); `BREVO_API_KEY`, `CORREO_REMITENTE` y `CORREO_DESTINO`:
  avisos reales (opcionales; sin ellos esos canales quedan simulados).

La redacción usa un servidor de inferencia de QVAC por HTTP (API compatible con OpenAI): el que presta la organización
del reto o uno propio con `qvac serve --openai`. Variables: `QVAC_URL`, `QVAC_API_KEY` (token Bearer) y `QVAC_MODELO`.
Sin `QVAC_URL`, la API responde con plantillas.

El modelo solo pone en palabras lo que ya calculó el motor. Recibe una lista corta de hechos, sin identificadores,
direcciones ni teléfonos de los hogares, y su texto se revisa antes de mostrarlo: si trae una cifra que no estaba en
los datos o se pasa del largo, sale la plantilla (`fuente: "plantilla"`). Lo mismo si el servidor está ocupado.

El asistente (`/ia/preguntar`, el chat del front) responde preguntas libres con llamadas a herramientas: el modelo
decide qué consultar (zonas por prioridad, detalle de una zona, indicadores, inmuebles más urgentes, explicación de un
inmueble, simulación del plan, emergencias, parámetros del modelo y última carga) y la API ejecuta esas consultas sobre
los resultados del motor. Las herramientas solo leen, y no devuelven direcciones, coordenadas ni hogares. La respuesta
trae el texto en el markdown sencillo que pinta el chat (`docs/contrato.md`), las `herramientas` usadas y `acciones`
con atajos de la app.

Datos de las personas de un inmueble (Ley 1581, `docs/contrato.md`): no salen de la API hacia el modelo. Las
herramientas no devuelven cuántas personas viven en un inmueble ni conteos de menores, adultos mayores o discapacidad,
y las variables del hogar que pesan en el puntaje salen nombradas sin su valor («Tenencia de la vivienda», no cuál
es). Los conteos de personas solo salen agregados por zona o por plan. El modelo tiene la orden de negarse aunque le
insistan y, además, la API revisa la respuesta (`revelaPersonas`): si trae conteos de personas o categorías del hogar
de un inmueble, que solo podrían ser inventados, le pide una vez que los quite y, si insiste, la reemplaza por una
negativa fija.

- Si la respuesta trae una cifra que no salió de las consultas, se le pide al modelo que la corrija. Si no había
  consultado nada, la siguiente ronda tiene que ser una consulta; si insiste sin consultar, la respuesta se descarta.
  Si consultó pero agregó una cifra propia, sale con un aviso al final.
- Sin QVAC, o si el servidor de inferencia está ocupado, responde con `fuente: "plantilla"`: las dos preguntas del
  reto (qué zonas atender primero y cuántos críticos bajan con el plan) salen de las mismas consultas; el resto, un
  aviso de que el asistente no está disponible.
- Fuera de tema: el asistente solo habla del riesgo de desastres en Barranquilla y de Cauce. La regla va al principio
  de sus instrucciones, con ejemplos de lo que rechaza (código, videojuegos, recetas, cálculos, traducciones, cultura
  general). Como el modelo no siempre la cumple, la API también revisa (`fueraDeTema`): si respondió sin consultar nada
  y su texto trae código o no habla de Cauce ni del riesgo, sale una frase fija en vez de lo que escribió. Un saludo o
  un agradecimiento no se rechazan.
- Cada pregunta admite hasta 5 rondas con el modelo y al modelo le llegan los últimos 10 mensajes del historial.

```bash
curl -X POST http://127.0.0.1:8787/api/v1/ia/preguntar -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"pregunta":"¿Cuántos inmuebles críticos bajarían de nivel si se ejecuta el plan?","historial":[]}'
```
