# Decisiones

Formato: fecha, decisión y por qué. Lo más reciente arriba.

## 2026-12-09

- **Las cuentas de los gestores las crea un superadministrador y cada quien elige su clave.** Hay un quinto rol,
  `superadmin`, que entra a todo y es el único que crea cuentas: da nombre, correo y rol, y al correo llega un enlace
  con un token de un solo uso (48 horas) para elegir la clave. Así nadie reparte claves por chat y el administrador
  nunca conoce la de otro. El superadministrador sale de `SUPERADMIN_CORREO` y `SUPERADMIN_CLAVE`: una cuenta que crea
  cuentas no puede tener la clave de demostración, así que en producción sin esas variables no existe. Las cuentas y
  las invitaciones siguen en el proceso, como las de prueba: se pierden al reiniciar la API (pendiente llevarlas a
  Postgres).
- **Avisos reales solo a la zona y a destinos de prueba.** El servidor envía por Telegram y correo (Brevo) los avisos a
  toda la zona, a un grupo y a un buzón de prueba configurados en el `.env`. Los avisos a hogares y los de SMS,
  WhatsApp y llamada quedan simulados: los hogares son sintéticos y sus teléfonos vienen enmascarados, así que no hay a
  quién escribir. Las alertas del servidor no tienen tope (con el sample son 10 zonas); el demo del front muestra seis.
- **El almacén en Postgres usa TypeORM con migraciones.** Es lo que espera encontrar quien conoce NestJS y deja el
  esquema versionado. Las entidades van con `EntitySchema` (sin decoradores, que necesitan metadatos que `tsx` no
  emite) y nunca con `synchronize`: cada cambio es una migración. Las geometrías se guardan como GeoJSON en columnas
  `geometry` de PostGIS, que TypeORM escribe con `ST_GeomFromGeoJSON`.
- **La API se hace con NestJS, no con Hono ni Fastify.** Da una estructura conocida (módulos, controladores,
  servicios, guards) que un equipo público acostumbrado a Spring o .NET puede heredar, y trae OpenAPI casi gratis
  (`/api/v1/docs`). Corre con `tsx`, sin compilar, como el resto del monorepo; a cambio la inyección de dependencias es
  siempre explícita (`@Inject`). No se escriben DTO como clases: los tipos siguen saliendo de `@cauce/contrato`.
- **Almacén con dos implementaciones.** En memoria para desarrollo y tests; Postgres con PostGIS en el compose. Los
  servicios hablan con una interfaz, así que la base no publica puertos y la demo no depende de ella para arrancar.
- **Ficha para la familia: pública, con código y QR, y sin datos personales.** Se abre en `#/ficha/<codigo>` sin
  cuenta y sin el marco de la app, y se puede imprimir en una hoja. Por la Ley 1581 solo lleva la vivienda y su riesgo
  (dirección aproximada, barrio, nivel, razones, qué hacer, medida del plan): nada de nombres, teléfonos, composición del
  hogar ni SISBÉN. Por eso las razones salen solo de la amenaza y la vulnerabilidad física, nunca de la social (que se
  calcula con los hogares), y lo que se imputó no se afirma. Los contactos son solo las líneas nacionales 123, 119 y 144;
  el punto de encuentro queda vacío hasta tener el dato y la hoja manda a preguntar en la Junta de Acción Comunal. El QR
  se dibuja en el navegador (`qrcode-generator`, SVG en línea, negro sobre blanco) para no mandar el enlace a un servicio
  externo. En mock el código sale del id del inmueble (8 caracteres en base 36) para que el enlace siga sirviendo en el
  mismo navegador; ese código se puede deducir del id, así que el servidor real debe generarlos al azar y sin relación
  con el id, porque quien tiene el código ve la dirección y el riesgo de esa vivienda.
- **Avisos semiautomáticos: el sistema redacta, una persona aprueba.** Cauce detecta las alertas (la lluvia de una
  estación pasa el umbral de una zona) y deja un borrador con texto de plantilla; alguien de planeación lo revisa, puede
  corregir el texto y lo aprueba con un clic (con una confirmación en línea, no un `confirm()` del navegador). Nada sale
  sin esa aprobación y queda anotado quién lo aprobó y cuándo (`aprobada_por`, `fecha_aprobacion`); lo descartado también
  queda en el historial. Solo planeación aprueba, descarta y crea avisos; los otros roles ven la bandeja y la consulta
  pública no la ve. Quién recibe qué: una alerta a la zona va a todos, sin lista de personas, por los canales elegidos
  (SMS, WhatsApp, llamada, Telegram, correo); un mensaje a hogares solo va a los que tienen `acepta_notificaciones` y por
  su canal preferido (SMS, WhatsApp o llamada; quien pidió "visita presencial" no se avisa desde aquí). Los teléfonos se
  muestran siempre enmascarados. En modo real, Telegram y correo salen de verdad y el resto queda como simulado; en mock
  todo queda simulado. En mock la bandeja vive en el navegador y los borradores salen de reproducir la lluvia de
  ejemplo (un borrador por zona que pasó su umbral, las seis que más lo pasaron). En real el navegador nunca recibe los
  hogares: el servidor elige los destinatarios. El contrato manda una notificación por canal y por hogar; la bandeja las
  junta en un solo aviso para quien aprueba (`apps/web/src/avisos/grupos.ts`).
- **Cargar datos: cada carga es una versión.** Se sube el archivo de inmuebles, se limpia y queda un reporte de qué se
  corrigió (filas inválidas o repetidas, coordenadas invertidas, barrios mal escritos, vacíos imputados con la moda de la
  zona) y qué se marcó para vigilar (construcciones nuevas, predios sin visita). La versión vigente no cambia hasta que
  alguien decide usar la nueva; el historial muestra qué cambió frente a la anterior. En modo mock la limpieza corre en
  el navegador con el mismo módulo que genera los datos de ejemplo (`apps/web/src/carga/limpieza.ts`), solo con CSV;
  en real la hace `POST /cargas` y acepta también XLSX.
- **Perfil básico de usuario: nombre, correo, foto y contraseña.** El rol no se edita (lo asigna el administrador
  de datos). La foto se recorta en cuadrado y se reduce en el navegador antes de subirla, así pesa poco. Mientras el back
  lo implementa, el perfil vive en el navegador y la contraseña solo como huella SHA-256; la cuenta de prueba entra sin
  contraseña hasta que se fija una.
- **Se cargan los cinco conjuntos del reto, cada uno con su historial.** Inmuebles, hogares, zonas, eventos y costos
  cambian con el tiempo (visitas, SISBÉN, POT, emergencias, presupuesto), así que todos se pueden subir con la misma
  limpieza, reporte y versiones. Usar una versión vuelve a puntuar (o, en costos, a presupuestar el plan). Los hogares
  son datos personales: el teléfono completo se enmascara y sin consentimiento claro no se notifica. La validación de
  coordenadas usa el área de las zonas cargadas, no una ciudad fija, para que sirva en otro municipio. La lluvia no se
  sube a mano: el back la consultaría sola (datos del IDEAM); los eventos sí, porque el consolidado de la UNGRD no se
  publica en tiempo real.
- **Dos formas de subir: inventario completo o solo cambios.** Con "completo", lo que no venga se retira (y si el archivo
  deja fuera más del 20 % de lo vigente, la carga queda con errores y la vigente no cambia, porque casi siempre era una
  actualización parcial; por la API se puede confirmar con `confirmar_retiro=true`). Con "solo cambios", los inmuebles del archivo
  se agregan o reemplazan en la versión vigente. Un archivo real puede venir de Excel: se aceptan cabeceras con otro
  formato, `;` como separador y coma decimal. Lo ilegible se imputa con la zona y se reporta; el nivel de amenaza ilegible
  se calcula con el polígono donde cae el punto. "Corregido" va en ámbar: es un aviso, no un error.
- **Ingreso provisional.** Mientras no exista `POST /auth/login`, el ingreso acepta campos vacíos y guarda la sesión en
  el navegador; solo sirve para diseñar las vistas por rol.
- **Mapa de calor por bandas de lejos, inmuebles de cerca.** Se probaron hexágonos y se descartaron: no aportaban y
  tapaban el mapa. El calor va por bandas de color del nivel de riesgo, en las tres vistas. Desde el zoom ~13,6 se ven
  los inmuebles (en 3D, cajas con su área y sus pisos). La amenaza se lee por el color del borde y de la etiqueta de cada
  zona; las insignias de amenaza van en leyendas, listas y filtros, no en el mapa (lo ensuciaban). La vista pública no
  muestra calor ni inmuebles.
- **Los filtros también ocultan zonas.** Una zona se pinta (borde, cauce, etiqueta y efectos) si tiene al menos un
  inmueble que pasa los filtros; sin filtros se ven todas.
- **"Simular amenazas" en 3D es ilustrativo, no un modelo físico.** Agua y lodo van pegados al terreno (las
  extrusiones no siguen el relieve exagerado y quedaban enterradas). El río se desborda desde el cauce hasta la franja
  alta y luego la media. El lodo baja en abanico desde lo más alto de la zona alta, en la dirección que da el relieve,
  y se detiene en el borde de la zona media: la zona ya incluye hasta dónde llega el material. Llamas y rocas son una
  capa de three.js con mallas instanciadas. El lodo está precortado en tramos que se encienden con la pintura (sin
  geometría nueva por cuadro). La animación sigue al arrastrar y se detiene sin zonas de amenaza en pantalla o con la
  cámara lejos.
- **Tres vistas del mapa: plano, 3D y satélite.** El 3D usa relieve real exagerado ×2,2, cielo y los edificios de OSM
  en gris para dar contexto urbano.
- **Contorno rojo de la selección en el mapa.** Con un filtro de zona, localidad o barrio, el mapa dibuja una línea roja
  a rayas sobre el terreno, encima del calor y de los rellenos de zona y debajo de los inmuebles. Con zona, es el borde
  exterior de su polígono de amenaza media. Con localidad o barrio (sin zona), es el casco convexo, con 60 m de holgura,
  de los polígonos de las zonas que pertenecen a esa localidad y ese barrio (si ninguna lo declara, de las zonas con
  inmuebles que pasan los filtros). Sin esos filtros no se dibuja. Se actualiza al cambiar los filtros y se monta de nuevo
  con el tema y la vista (2D, 3D, satélite). Geometría en `src/mapa/geometrias.ts`.
- **Las listas de los desplegables salen del panel.** La lista de `Selector` va en un portal con `position: fixed`,
  ubicada según el campo: alineada a su borde derecho si no cabe a la derecha y hacia arriba si no cabe abajo. Así no
  ensancha ni desborda el panel con scroll.
- **Nombre provisional "Cauce".** Se decide el nombre final más adelante; la marca y el fondo de flujo están en `src/ui`.
- **El navegador no recibe datos de hogares ni de las personas de cada inmueble.** Dónde viven menores de 5, adultos
  mayores o personas con discapacidad no se muestra a nadie, tampoco a funcionarios, ni puede sacarse de la pestaña Red.
  `GET /inmuebles` y `GET /inmuebles/:id` mandan el inmueble sin `num_hogares`, `num_personas`, `menores_5`,
  `adultos_mayores` ni `personas_discapacidad` (`sinPersonas` del contrato), y `/inmuebles/:id` ya no trae hogares. Las
  contribuciones del factor social se nombran sin su valor («Población dependiente», «Condición socioeconómica
  (SISBÉN)»). El front reordena con los factores A, Vf, Vs y E (`reponderar`, que desempata por la posición que ya
  traía); lo que necesita personas (indicadores por nivel, plan y tope del presupuesto) lo calcula el servidor en
  `POST /simulacion` y llega solo agregado. Por eso la lista ya no ordena por número de personas. En modo mock el
  navegador hace de servidor y guarda aparte los datos completos.
- **Vulnerables solo en totales grandes y sin filtros.** El plan ya no dice personas ni vulnerables por intervención
  (había intervenciones de un solo inmueble), ni el asistente por zona. Los totales de menores, adultos mayores y
  personas con discapacidad van en `null` con filtros o si cubren menos de 10 inmuebles. El orden del plan sigue
  pesando a las personas vulnerables, pero solo el servidor ve esa cifra. Queda un riesgo menor: comparar dos
  simulaciones con pesos o presupuestos muy parecidos podría aislar pocas casas; si hace falta, el siguiente paso es
  redondear esos totales.
- **La ficha solo anuncia medidas de un plan aprobado.** «Lo que viene» sale del último plan aprobado, nunca de la
  simulación en pantalla: decirle a una familia que viene una obra que nadie aprobó le da falsas esperanzas.
- **Cortes de nivel 20 / 35 / 50, no 25 / 50 / 75.** El puntaje multiplica amenaza por vulnerabilidad; con cortes
  lineales nadie llega a crítico. Un corte c equivale a √(c/100) en ambos factores (crítico ≈ 0,71 en los dos).
- **Orden del plan en dos niveles.** Primero lo que baja inmuebles críticos (por millón invertido) y después lo que
  solo reduce el puntaje; si no, las medidas baratas de comunicación quedan siempre de primeras.
- **Limpieza del mock desechable.** `apps/web/scripts/generar-mock.ts` limpia el sample solo para el modo mock; cuando
  la carga del back esté lista, el mock se genera con ella.
- **Solo datos del sample.** Son sintéticos; cruzarlos con capas reales (Alcaldía, DANE, POT) no tiene sentido porque
  las zonas no existen. Los datos abiertos se usan solo para contexto o para el mapa base, y se citan.
- **Monorepo con npm workspaces y Node 24.** `apps/web` (React, Vite, MapLibre), `apps/api` (Node, TypeScript,
  Postgres con PostGIS), `packages/contrato` (tipos) y `packages/motor` (cálculo).
- **El motor es compartido.** El front simula en vivo y el back calcula los resultados oficiales con las mismas funciones.
- **Primero el contrato.** El front avanza con `VITE_API=mock` mientras el back implementa las mismas rutas.
- **IA local con QVAC.** Redacta textos a partir de datos ya calculados; los datos de hogares no salen del servidor.
  Sin QVAC, plantillas.
- **Cuatro roles:** consulta pública (solo agregados), planeación, campo y administrador de datos.
- **Cada carga es una versión** con su reporte de calidad; los resultados y planes apuntan a una carga.
- **Notificaciones:** correo y Telegram reales; SMS y WhatsApp simulados en una bandeja de salida.
- **Despliegue en tres capas:** servidor con Cloudflare Tunnel, front estático en Cloudflare Pages en modo mock y
  todo el stack en local.
