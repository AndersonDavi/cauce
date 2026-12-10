# Contrato entre front y back

Los tipos viven en `packages/contrato/src` y son la única definición del dominio. Front y back los importan desde
`@cauce/contrato`; nadie los redefine. Un cambio al contrato va en un commit `contrato:` y se avisa en un issue con la
etiqueta `contrato`.

## Convenciones

- API REST bajo `/api/v1`, JSON y GeoJSON en EPSG:4326.
- Nombres de campo en español, iguales a los del sample.
- Fechas en ISO 8601; las lecturas de lluvia usan `AAAA-MM-DD HH:mm` en hora local, como el sample.
- Sesión con `Authorization: Bearer <token>`. Sin token, solo las rutas `publico`.
- Errores: código HTTP y cuerpo `{ "error": "mensaje en español" }`.
- El front tiene un modo mock (`VITE_API=mock`) que responde las mismas rutas con datos de ejemplo de la misma forma.

## Rutas

La lista completa, con roles y tipos, está en `packages/contrato/src/rutas.ts`. Resumen:

| Grupo | Rutas | Roles |
| --- | --- | --- |
| Sesión | `POST /auth/login`, `GET /auth/yo` | todos |
| Clave olvidada | `POST /auth/recuperar` (correo; responde 204 siempre), `POST /auth/recuperar/confirmar` (correo, código de 6 dígitos y clave nueva; devuelve la sesión) | sin login |
| Perfil propio | `PATCH /auth/yo` (nombre, correo), `PUT`/`DELETE /auth/yo/foto` (multipart `foto`), `POST /auth/yo/clave` (actual y nueva) | funcionarios |
| Verificación en dos pasos | `POST /auth/segundo-factor/configurar` (primera vez: código, clave definitiva), `POST /auth/segundo-factor` (código) | sin sesión, con el desafío de `POST /auth/login` |
| Gestores | `GET /usuarios`, `POST /usuarios` (nombre, correo y rol), `POST /usuarios/:id/invitacion` (enlace nuevo), `PATCH /usuarios/:id` (rol), `POST /usuarios/:id/desactivar` y `/reactivar` (acceso) | superadministrador |
| Invitación | `POST /auth/invitacion` (token; dice de quién es), `POST /auth/invitacion/aceptar` (token y clave nueva; devuelve la sesión) | sin login |
| Pública | `GET /publico/zonas`, `GET /publico/zonas.geojson`, `GET /alertas` | sin login (solo agregados) |
| Datos | `GET /zonas`, `GET /inmuebles`, `GET /inmuebles/:id`, `GET /eventos`, `GET /costos` | funcionarios |
| Cargas | `POST /cargas`, `GET /cargas`, `GET /cargas/:id`, `GET /cargas/diferencia`, `POST /cargas/:id/usar` | admin de datos y planeación suben y eligen la versión en uso; funcionarios consultan |

`POST /cargas` recibe `multipart/form-data` con tres campos: `archivo`, `conjunto` (`inmuebles`, `hogares`, `zonas`,
`eventos` o `costos`; las zonas van en GeoJSON, el resto en CSV o XLSX) y `modo`:
`completo` (es el inventario entero; lo que no venga queda retirado) o `cambios` (solo nuevos o corregidos; se mezclan
con la versión vigente y no se retira ninguno). Devuelve la `Carga` con su reporte.

Versión en uso: una carga `lista` queda como la vigente de su conjunto apenas se sube. `POST /cargas/:id/usar` vuelve
a una versión anterior (solo `lista` y del mismo conjunto; 409 si tiene errores o ya es la vigente): los resultados, el
plan y los avisos se recalculan con ella y el cambio queda en la auditoría (`uso_carga`). Devuelve la `Carga`.
`GET /cargas` marca con `vigente: true` la versión en uso de cada conjunto.

La limpieza de referencia, con las
mismas reglas y tests, está en `apps/web/src/carga/limpieza.ts`: columnas sin importar mayúsculas, tildes ni separador,
números con coma decimal, valores ilegibles imputados con la zona (hallazgo `valor_corregido`) y el nivel de amenaza por
el polígono donde cae el punto. Los demás conjuntos están en `apps/web/src/carga/conjuntos.ts` (hogares de inmuebles que
existen, teléfonos completos enmascarados con el hallazgo `dato_sensible`, zonas con todos sus anillos bien formados,
eventos de zonas que existen y con fecha legible, costos positivos). Una columna repetida deja el hallazgo
`columna_repetida` (gana el primer valor no vacío) y una carga completa que retiraría más del 20 % de lo vigente queda con
errores con el hallazgo `retiro_excesivo`, salvo que `POST /cargas` traiga `confirmar_retiro=true`. Cada conjunto tiene su historial y su versión vigente; la `Carga` dice de
qué `conjunto` es y cuántos `registros` trae. El plan toma los costos de la versión vigente (`costosDesde` en el motor).
| Modelo | `GET/PUT /modelo/parametros`, `GET /resultados`, `GET /resultados.csv`, `GET /indicadores` | planeación edita |
| Simulación en vivo | `POST /simulacion` (`modelo`, `presupuesto_cop`, `filtros`): indicadores por nivel, plan, después por inmueble (solo factores y nivel) y costo de atender todo | funcionarios |
| Plan | `POST /planes/simular`, `POST /planes`, `GET /planes`, `GET /planes/:id`, `POST /planes/:id/aprobar` | planeación |
| Lluvia | `GET /lluvia/estaciones`, `GET /lluvia`, `GET /alertas` | funcionarios |
| Notificaciones | `POST /notificaciones` (crea un borrador), `GET /notificaciones`, `POST /notificaciones/:id/aprobar`, `POST /notificaciones/:id/descartar` | planeación aprueba; nada sale sin aprobación |
| Ficha para la familia | `POST /fichas` (crea el código de una vivienda), `GET /fichas/:codigo` | crear: planeación y campo; ver: sin login, solo con el código |
| Campo | `GET /visitas`, `POST /visitas` | campo |
| Agenda de visitas | `GET /visitas/agenda`, `POST /visitas/agenda` (`id_inmueble`, `fecha` AAAA-MM-DD; planeación agrega `funcionario`), `DELETE /visitas/agenda/:id` | campo y planeación |
| IA | `POST /ia/redactar`, `POST /ia/preguntar` (asistente con herramientas del motor), `GET /ia/estado` (modelo y tiempos de la última respuesta) | redactar: planeación y campo; preguntar y estado: funcionarios |
| Auditoría | `GET /auditoria` | planeación y admin de datos |

**Gestores y superadministrador.** El rol `superadmin` entra a todas las rutas que piden sesión (en `rutas.ts` se agrega
solo a cada una) y es el único que ve y crea cuentas. `POST /usuarios` recibe `nombre`, `correo` y `rol` (`planeacion`,
`campo` o `admin_datos`; otro superadministrador no se crea desde la app), responde 201 con el `Gestor` en estado
`invitado` y manda al correo un enlace `<web>/#/invitacion/<token>`. Si el correo no sale responde 502 (o 503 si el
servidor no tiene correo) y la cuenta no queda creada; con un correo que ya tiene cuenta, 409. El token (43 caracteres)
vence a las 48 horas y sirve una sola vez. La página del enlace llama a `POST /auth/invitacion` con `{ token }` para
mostrar nombre, correo y rol, y a `POST /auth/invitacion/aceptar` con `{ token, nueva }`, que deja la cuenta `activo` y
devuelve la `Sesion` (entra directo, como al recuperar la clave). Un token que no existe, ya se usó o venció responde
400 con el mismo mensaje. Mientras no elija su clave, la cuenta no ingresa ni recupera clave. `POST /usuarios/:id/invitacion`
manda un enlace nuevo y anula el anterior (429 antes de un minuto, 409 si la cuenta ya está activa). `GET /usuarios`
devuelve todas las cuentas como `Gestor`: los datos de `Usuario` más `estado` e `invitacion_vence`.

El superadministrador también cambia el rol de un gestor (`PATCH /usuarios/:id` con `rol`; vale desde su siguiente
llamada, porque el rol de cada petición sale de la cuenta y no del token) y le quita o le devuelve el acceso
(`POST /usuarios/:id/desactivar` y `/reactivar`). Sin acceso, la cuenta queda `desactivada`: no ingresa (responde como
una clave equivocada), no recupera la clave, su enlace pendiente se anula y sus sesiones dejan de valer; al devolverle el
acceso tiene que ingresar otra vez. Ninguna de las tres rutas sirve sobre otro superadministrador ni sobre la propia cuenta (403).

## Cálculo

El puntaje, los niveles, los indicadores y el plan salen de `@cauce/motor` (funciones puras). El back lo usa para los
resultados oficiales de cada carga; el front, para simular en vivo cuando se mueven pesos o presupuesto.

La IA (`/ia/redactar`) solo redacta a partir de números ya calculados. Si QVAC no responde, devuelve una plantilla
(`fuente: "plantilla"`).

**Datos de personas: no salen ligados a un inmueble.** Ninguna ruta manda, por inmueble, cuántas personas viven ahí ni
cuántas son menores de 5, adultos mayores o con discapacidad, ni sus hogares: tampoco a funcionarios, para que no se
puedan leer en la pestaña Red del navegador. `GET /inmuebles` y `GET /inmuebles/:id` traen el inmueble sin esos campos
(`InmuebleMapa`, `sinPersonas`), y las contribuciones del factor social van con el nombre de la variable, sin su valor.
Lo que necesita esas cifras se calcula en el servidor y sale como total: `GET /indicadores` y `POST /simulacion`.
Tampoco salen por grupo chico: el plan no dice personas ni vulnerables por intervención (una puede cubrir una sola casa;
`planSinPersonas` los quita también de los planes guardados antes), y los menores, adultos mayores y personas con
discapacidad de un total van en `null` si hay filtros o si el grupo tiene menos de `MINIMO_INMUEBLES_VULNERABLES` (10)
inmuebles. El asistente tampoco los da por zona.

**Datos de personas: el asistente no los da.** Ni `/ia/preguntar` ni sus herramientas devuelven datos de un hogar o de las
personas de un inmueble o dirección (conteos de menores, adultos mayores, discapacidad, SISBÉN, tenencia, teléfonos,
nombres). Solo cifras agregadas por zona o por plan, y qué factores suben el puntaje de un inmueble, sin conteos. El prompt de
sistema de QVAC debe decir esto y negarse a responderlo aunque el funcionario insista; las herramientas del motor que
use no deben exponer esos campos por inmueble. La ficha del mapa tampoco los muestra: solo el aporte de cada variable.

El asistente (`/ia/preguntar`) devuelve `texto` en markdown sencillo, que el chat pinta así: **negrita**, listas con
`- ` o `1. `, fórmulas LaTeX en bloque entre `$$…$$` o `\[…\]` (pueden ocupar varias líneas) y en línea entre `$…$`
o `\(…\)`; también admite química con `\ce{…}`. El prompt de sistema de QVAC debe pedirle escribir las fórmulas
así, nunca como imagen ni con HTML. Dos gráficas se piden con una línea sola: `[[pesos:wf,ws]]` y
`[[escala:medio,alto,critico]]` (un cuarto número opcional marca el puntaje de un inmueble).

**Verificación en dos pasos.** Al superadministrador, `POST /auth/login` le responde un `DesafioSegundoFactor` en vez de
la `Sesion` (`RespuestaIngreso = Sesion | DesafioSegundoFactor`). La primera vez es `"configurar"`, con `otpauth_uri` para
el QR de la app de autenticación, y se termina con `POST /auth/segundo-factor/configurar` (`desafio`, `codigo` de 6
dígitos y `nueva`, la clave definitiva, distinta de la temporal del servidor). Las siguientes es `"verificar"` y se
termina con `POST /auth/segundo-factor` (`desafio`, `codigo`). El desafío vence a los 5 minutos y admite 5 códigos
equivocados. Los demás roles siguen recibiendo la `Sesion` directo.
