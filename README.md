<p align="center">
  <img src="docs/img/logo.svg" width="72" height="72" alt="Cauce">
</p>

<h1 align="center">Cauce</h1>

<p align="center">
  <strong>El territorio ya sabe dónde está el riesgo. Cauce le dice por dónde empezar.</strong><br>
  Riesgo explicable por inmueble, plan de prevención por zona y avisos a las familias, con IA local.
</p>

<p align="center">
  Reto «Territorio Previene» · Hackatón Territorios Inteligentes · Barranquilla, 9 y 10 de diciembre de 2026<br>
  Licencia MIT · Datos sintéticos del reto · IA con <a href="https://docs.qvac.tether.io">QVAC</a>, sin nubes de pago
</p>

<p align="center">
  <img src="docs/img/territorio.webp" alt="Territorio: lista priorizada, mapa 3D y la ficha del inmueble con el porqué de su puntaje">
</p>

## Las dos preguntas, en pantalla

> **¿Qué zonas atiendo primero, con qué medida y por qué?**
> **¿Cuántos inmuebles críticos bajarían de nivel si se ejecuta el plan?**

Con el sample del reto y $10.000 M de presupuesto, **61 de los 109 inmuebles críticos bajan de nivel (−56 %)** y
**371 personas salen del riesgo crítico**: 78 menores de 5 años, 51 adultos mayores y 7 personas con discapacidad.
El plan atiende 14 zonas por $9.975 M, con la combinación de medidas que más riesgo baja y el porqué de cada una.

<table>
  <tr>
    <td width="50%"><img src="docs/img/plan.webp" alt="Plan: meta, presupuesto, pesos y zonas en orden"></td>
    <td width="50%"><img src="docs/img/asistente.webp" alt="Tino, el asistente, responde con las cifras del plan"></td>
  </tr>
  <tr>
    <td><strong>Plan por zona.</strong> Mueve el presupuesto o los pesos y la meta cambia en vivo; el mapa muestra el antes y el después. «Imprimir plan» lo saca como documento.</td>
    <td><strong>Tino.</strong> Pregúntale al plan en tus palabras. Las cifras salen del motor, no de la IA; la IA (QVAC) solo redacta.</td>
  </tr>
  <tr>
    <td><img src="docs/img/cargas.webp" alt="Cargar datos: conjuntos, pasos y reporte de calidad"></td>
    <td><img src="docs/img/avisos.webp" alt="Avisos: borradores por aprobar con vista previa por canal"></td>
  </tr>
  <tr>
    <td><strong>Cargar datos.</strong> Cada archivo se limpia solo y queda como versión nueva, con su reporte: qué se corrigió y qué se marcó.</td>
    <td><strong>Avisos.</strong> Cuando la lluvia pasa el umbral de una zona, Cauce redacta el aviso y planeación lo aprueba. Si nadie lo revisa en 10 minutos, el aviso a la zona sale solo; si era falso, se aclara.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/publico.webp" alt="Consulta pública: riesgo agregado por zona, sin inmuebles ni hogares"></td>
  </tr>
  <tr>
    <td colspan="2"><strong>Consulta pública.</strong> Sin cuenta, solo agregados por zona, las alertas activas y qué hacer si vives ahí: ningún inmueble ni ningún dato de las familias (Ley 1581).</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/img/celular-ruta.webp" width="300" alt="Celular del funcionario de campo: la ruta del día en el mapa, en orden, con Google Maps"></td>
    <td align="center"><img src="docs/img/celular-visitas.webp" width="300" alt="Celular del funcionario de campo: visitas por hacer, agenda y hechas"></td>
  </tr>
  <tr>
    <td colspan="2"><strong>En campo, desde el celular.</strong> El funcionario ve su ruta del día en orden (la más urgente y luego la más cercana), la abre en Google Maps y registra la visita: el riesgo de la vivienda se actualiza con lo que vio.</td>
  </tr>
</table>

## Cómo funciona

1. **Limpia los datos.** Inmuebles, hogares, zonas de amenaza, eventos y costos pasan por la misma limpieza: filas
   repetidas, coordenadas invertidas, barrios mal escritos, valores vacíos imputados con la zona y teléfonos sin
   enmascarar. Todo queda en un reporte de calidad ([datos y limpieza](docs/datos.md)).
2. **Explica el riesgo de cada inmueble.** `R = 100 × A × (wf·Vf + ws·Vs) × E`: amenaza, vulnerabilidad física,
   vulnerabilidad social y exposición, con el aporte de cada variable a la vista. Niveles con cortes 20 / 35 / 50
   ([modelo de riesgo](docs/modelo.md)).
3. **Arma el plan por zona.** A cada grupo de inmuebles le asigna una medida (reubicar, obra, mejoramiento, vigilar,
   comunicar), simula su efecto y ordena por beneficio por millón invertido, dando más peso a menores, adultos mayores
   y personas con discapacidad. En cada grupo compara mitigar con reubicar: costo, críticos que bajan y por qué se elige
   una.
4. **Avisa con aprobación.** Alertas por lluvia, borradores redactados por la IA local, aprobación de planeación y
   envío por el canal que cada hogar prefiere, solo si aceptó recibir avisos.
5. **Visitas desde el celular.** El funcionario de campo ve qué inmuebles visitar primero, llega con «Cómo llegar» y
   registra el estado que vio; sin señal, la visita queda en el celular y se envía sola al volver. Planeación las consulta.

## Entregables

| Entregable | Dónde |
| --- | --- |
| Prototipo funcional | Esta app: instrucciones abajo para correrla en local |
| Modelo de clasificación | [`docs/modelo.md`](docs/modelo.md) · resultados en [`data/resultados/resultados.csv`](data/resultados/resultados.csv) (`id_inmueble`, `puntaje`, `nivel`, `posicion`) |
| Plan de prevención por zona | [`docs/plan-prevencion.md`](docs/plan-prevencion.md) y «Imprimir plan» en la app |
| Documento de integración | [`docs/integracion.md`](docs/integracion.md) |
| Datos y limpieza | [`docs/datos.md`](docs/datos.md) y el panel «Datos» de la app |

## IA local con QVAC

Toda la inferencia va por **QVAC**, un modelo abierto en un servidor de inferencia propio, con API compatible con
OpenAI. No hay llamadas a nubes de IA de pago.

```
Navegador ──> nginx ──> API (NestJS) ──> motor de Cauce (cifras)
                            │
                            └──> QVAC /v1/chat/completions (solo redacta)
```

- **Qué entra al modelo:** cifras agregadas por zona o por plan y los factores ya calculados por el motor. Nunca datos
  de un hogar (conteos de personas, SISBÉN, tenencia, teléfonos).
- **Qué hace:** el asistente llama herramientas del motor (`simular_plan`, `zonas_por_prioridad`, `indicadores`,
  `explicar_inmueble`…) y redacta la respuesta; la API revisa que cada cifra exista en los datos. También redacta los
  avisos.
- **Si QVAC no responde:** sale una plantilla con las mismas cifras (`fuente: "plantilla"`).

Se puede usar el servidor de inferencia que presta la organización del reto o uno propio con la CLI de QVAC:

```bash
npm i -g @qvac/cli
qvac serve --openai --api-key-file <archivo-con-el-token>   # http://127.0.0.1:11435
```

Después se configuran `QVAC_URL`, `QVAC_API_KEY` y `QVAC_MODELO` en la API (ver [variables de entorno](#variables-de-entorno)).

## Correr en local

Requiere **Node 24** (`.nvmrc`) y, para la opción con Docker, Docker Desktop.

### Opción 1: solo el front, con datos de ejemplo

Lo más rápido para ver la app. El navegador hace de servidor con el sample del reto; no necesita API ni base de datos.

```bash
npm install
npm run dev            # http://127.0.0.1:5173 (VITE_API=mock por defecto)
```

### Opción 2: front y API en local

```bash
npm install
cp apps/api/.env.example apps/api/.env    # opcional: QVAC, Telegram, correo
cp apps/web/.env.example apps/web/.env    # pon VITE_API=real
npm run dev:api        # API en http://127.0.0.1:8787/api/v1 (almacén en memoria)
npm run dev            # front en http://127.0.0.1:5173, llega a la API por el proxy de Vite
```

Entra con una de las cuentas de demostración: `planeacion`, `campo` o `datos`, con la clave `CLAVE_DEMO` (por defecto
`cauce-demo`). Son de prueba: nunca uses una clave real. «Ver la consulta pública sin cuenta» abre la vista pública.

#### El superadministrador en local

Es la cuenta que crea, invita y da de baja a los gestores (pantalla **Gestores**). En desarrollo hay uno de prueba,
`superadmin@cauce.example`, con la clave `CLAVE_DEMO`; en la pantalla de ingreso, el botón `superadmin` llena sus datos.

1. Entra con esa cuenta. En el **primer ingreso** Cauce pide configurar la verificación en dos pasos: escanea el QR con
   una app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…), escribe el código de 6 dígitos
   y elige una clave definitiva.
2. Desde ahí, cada ingreso pide la clave y el código de la app.
3. Para usar tu propio correo, define `SUPERADMIN_CORREO` y `SUPERADMIN_CLAVE` en `apps/api/.env` (van las dos o
   ninguna). La clave es temporal: en el primer ingreso se cambia por la definitiva.

Las cuentas viven en la memoria de la API: al reiniciarla, el superadministrador vuelve a la clave del `.env` y la
verificación en dos pasos se configura otra vez (borra la entrada vieja de tu app de autenticación). En producción
(`NODE_ENV=production`) no hay superadministrador de prueba: sin `SUPERADMIN_CORREO` y `SUPERADMIN_CLAVE` nadie puede
crear cuentas.

Las invitaciones a gestores nuevos llegan por correo si está configurado Brevo (`BREVO_API_KEY` y `CORREO_REMITENTE`);
sin él, en desarrollo el enlace de la invitación sale en la consola de la API (`[solo en desarrollo] Enlace de
invitación para …`) para abrirlo a mano. En producción, sin correo no se pueden enviar invitaciones.

### Opción 3: todo con Docker (como en producción)

nginx sirve el front y es la única entrada; la API y Postgres con PostGIS quedan en la red interna de Docker.

```bash
cp .env.example .env   # define al menos POSTGRES_PASSWORD y SECRETO_SESION
docker compose up -d --build
```

- App: http://127.0.0.1:8080 · API: http://127.0.0.1:8080/api/v1/salud · OpenAPI: http://127.0.0.1:8080/api/v1/docs
- La primera vez la API carga el sample del reto en la base; los datos quedan en el volumen `datos_db`.
- Para apagar: `docker compose down` (con `-v` se borran también los datos).
- Más detalles en [`infra/README.md`](infra/README.md).

## Variables de entorno

Ningún `.env` se sube al repo: copia el `.env.example` que corresponda y pon tus valores.

### Front (`apps/web/.env`)

| Variable | Por defecto | Para qué |
| --- | --- | --- |
| `VITE_API` | `mock` | `mock`: datos de ejemplo en el navegador. `real`: llama a `/api/v1` |
| `VITE_CUENTAS_PRUEBA` | vacío | Solo en local con `vite dev`: muestra las cuentas de prueba en el ingreso (`planeacion,campo,datos`). Nunca aparece en un build de producción |
| `VITE_CLAVE_PRUEBA` | vacío | La clave de esas cuentas de demostración |

### API (`apps/api/.env`) y Docker (`.env` en la raíz)

| Variable | Por defecto | Para qué |
| --- | --- | --- |
| `PUERTO` · `HOST` | `8787` · `127.0.0.1` | Dónde escucha la API (solo `apps/api/.env`) |
| `ALMACEN` | `memoria` (API) · `postgres` (Docker) | `memoria`: datos en el proceso, se pierden al reiniciar. `postgres`: base con PostGIS |
| `DATABASE_URL` | vacío | Conexión a Postgres cuando `ALMACEN=postgres` fuera de Docker |
| `POSTGRES_PASSWORD` | — | Clave de la base del compose (obligatoria con Docker) |
| `PUERTO_WEB` | `8080` | Puerto local de la app con Docker |
| `IMAGEN_POSTGIS` | `postgis/postgis:17-3.5-alpine` | En un Mac con Apple Silicon, una imagen arm64 (por ejemplo `imresamu/postgis:17-3.5-alpine`) |
| `CARPETA_SAMPLE` | `data/sample` | Datos de la carga inicial |
| `QVAC_URL` | vacío | Servidor de QVAC, sin `/v1`. Vacío = plantillas. Desde Docker a un QVAC en el mismo equipo: `http://host.docker.internal:11435` |
| `QVAC_API_KEY` | vacío | Token Bearer del servidor de QVAC |
| `QVAC_MODELO` | vacío | Id del modelo, como lo lista `/v1/models` |
| `QVAC_LIMITE_S` | `15` | Segundos que se espera cada respuesta de QVAC. Con QVAC en un portátil sin GPU dedicada, súbelo (por ejemplo, 120) |
| `QVAC_SIN_RAZONAR` | vacío | `1` agrega `/no_think` al mensaje de sistema: los Qwen3 pequeños en local responden sin razonar antes, mucho más rápido |
| `SECRETO_SESION` | vacío | Cadena larga al azar para firmar los tokens. Vacío = uno nuevo en cada arranque (las sesiones se pierden al reiniciar) |
| `CLAVE_DEMO` | `cauce-demo` | Clave de las cuentas de demostración |
| `SUPERADMIN_CORREO` · `SUPERADMIN_CLAVE` | vacío | Superadministrador: la cuenta que crea las de los gestores. Van las dos o ninguna; sin ellas solo hay uno de prueba en desarrollo. La clave es **temporal**: en el primer ingreso se configura la verificación en dos pasos (app de autenticación) y se elige la definitiva. Como las cuentas viven en memoria, al reiniciar la API vuelve a ser la del `.env` y se configura otra vez |
| `URL_WEB` | `http://localhost:5173` (Docker: `http://127.0.0.1:8080`) | Dirección de la web, para los enlaces de invitación que van por correo |
| `TELEGRAM_BOT_TOKEN` · `TELEGRAM_CHAT_ID` | vacío | Avisos a toda la zona por un grupo de Telegram. Sin ellos, el canal queda simulado |
| `ENVIO_SIN_REVISION_MIN` | `10` | Minutos que espera el aviso de una alerta de lluvia reciente antes de salir solo a toda la zona. `no` lo apaga |
| `BREVO_API_KEY` · `CORREO_REMITENTE` | vacío | Correo por Brevo: códigos para recuperar la clave, enlaces de invitación y avisos por correo |
| `CORREO_DESTINO` | vacío | Buzón de prueba que recibe los avisos a la zona |
| `LIMITE_INGRESOS_POR_MINUTO` · `LIMITE_RECUPERACION` | `10` · `5` | Intentos por dirección IP: ingresos por minuto y pedidos de código cada 10 minutos |

SMS, WhatsApp y llamada siempre quedan simulados en el prototipo.

## Comandos

```bash
npm test               # todas las pruebas (motor, front y API)
npm run typecheck      # tipos de todo el repo
npm run mock           # regenera los datos de ejemplo del front desde data/sample
npm run resultados     # regenera data/resultados/resultados.csv con el motor
npm run plan           # regenera docs/plan-prevencion.md con el motor
npm run build          # build de producción del front
```

## Estructura

```
apps/web           Front: mapa, lista priorizada, plan, avisos, cargas, consulta pública y asistente (React, Vite, MapLibre)
apps/api           API: sesión y roles, cargas y limpieza, modelo, planes, alertas y avisos, fichas, auditoría, QVAC (NestJS)
packages/contrato  Tipos del dominio y rutas de la API que comparten front y API
packages/motor     Puntaje, niveles, plan y meta como funciones puras, con pruebas
data/sample        Sample sintético del reto (no se edita)
data/resultados    Archivo de resultados del modelo
docs/              Datos, modelo, plan, integración, contrato y decisiones
infra/             nginx, Dockerfiles y el compose
```

## Documentación

- [Datos y limpieza](docs/datos.md) · [Modelo de riesgo](docs/modelo.md) · [Plan por zona](docs/plan-prevencion.md)
- [Integración](docs/integracion.md) · [Contrato front-API](docs/contrato.md) · [Decisiones](docs/decisiones.md)
- [API](apps/api/README.md) · [Infraestructura](infra/README.md)

## Privacidad

Cauce trata datos de hogares (Ley 1581 de 2012) con minimización y acceso por rol: los teléfonos se enmascaran, la
consulta pública solo muestra agregados por zona, la ficha para la familia no lleva datos de las personas y la IA
nunca recibe datos de un hogar. Detalles en el [documento de integración](docs/integracion.md#6-protección-de-datos-personales-ley-1581-de-2012).

## Créditos

- Datos: sample sintético del reto «Territorio Previene» (`data/sample/`). No representa ningún mapa oficial de amenaza.
- Nombres de barrios: «Barrios de Barranquilla según POT», Alcaldía de Barranquilla, [datos.gov.co](https://www.datos.gov.co/d/qui6-qeux) (CC BY-SA 4.0), procesados con `apps/web/scripts/barrios-pot.mjs`.
- Mapa base: [OpenFreeMap](https://openfreemap.org) y © [OpenStreetMap](https://www.openstreetmap.org/copyright); relieve: Terrain Tiles (AWS Open Data).
- Guía de uso: [driver.js](https://driverjs.com) (MIT).
- Estilo visual inspirado en Paradero (MIT). De Paradero vienen también las ideas de ubicar la dirección en el teléfono con las esquinas de OpenStreetMap (`apps/web/scripts/esquinas-osm.mjs`) y de sugerir lugares conocidos al buscar (`apps/web/scripts/lugares-osm.mjs`, que genera `apps/web/public/lugares.json`), reescritas aquí.

## Licencia

[MIT](LICENSE).
