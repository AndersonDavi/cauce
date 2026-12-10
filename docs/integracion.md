# Documento de integración

Cómo se conecta Cauce con los sistemas de la Alcaldía, cómo se mantienen al día sus datos, por dónde avisa y cómo
protege los datos personales. Lo que ya funciona en el prototipo se dice en presente; lo que falta para producción
está marcado como **siguiente paso**.

## 1. Dónde encaja

Cauce no reemplaza ningún sistema: toma lo que ya existe (catastro, SISBÉN, POT, registro de emergencias, estaciones
de lluvia), lo cruza por inmueble y devuelve tres cosas que hoy no hay: el riesgo de cada inmueble con su porqué, el
plan por zona con su meta y los avisos a las familias con aprobación. Todo sale por una API REST documentada, así que
cualquier otro sistema puede leer los resultados sin pasar por la interfaz.

```
Catastro ─┐                                                  ┌─> Mapa y lista (funcionarios)
SISBÉN ───┤                                                  ├─> Consulta pública (solo agregados)
POT ──────┼─> Cargas versionadas ─> Motor de riesgo y plan ──┼─> resultados.csv, plan por zona
Emergencias┤   (limpieza + reporte)   (@cauce/motor)          ├─> Avisos con aprobación (Telegram, correo, SMS…)
Lluvia ───┘                                                  └─> API REST /api/v1 (OpenAPI)
```

## 2. Conexión con los sistemas institucionales

| Sistema | Qué aporta | Llave de cruce | Cómo entra |
| --- | --- | --- | --- |
| **Catastro** | Predio, dirección, uso, estrato, avalúo, área, pisos, material y año de construcción | `codigo_predial` | Conjunto *inmuebles*. Los asentamientos informales no tienen predio: entran con un `id_inmueble` propio y el campo `tipo_ocupacion`, y la visita de campo los confirma. |
| **SISBÉN** | Grupo SISBÉN del hogar | `id_hogar` ↔ `id_inmueble` | Conjunto *hogares*. **Siguiente paso:** consulta autorizada por convenio de intercambio de información, solo del campo `grupo_sisben` de los hogares en zona de amenaza, nunca una copia masiva de la base. |
| **POT** | Polígonos de amenaza alta y media, cauces y umbral de lluvia por zona | `id_zona` | Conjunto *zonas* en GeoJSON. Las capas del sample se reemplazan por las oficiales del POT sin tocar el código: el nivel de amenaza de cada inmueble se recalcula por el polígono donde cae. |
| **Emergencias** (123, bomberos, Defensa Civil, oficina de gestión del riesgo) | Eventos históricos por zona: fecha, tipo, viviendas y personas afectadas | `id_zona` y coordenadas | Conjunto *eventos*. La frecuencia de eventos de la zona sube la amenaza de sus inmuebles. |
| **Estaciones de lluvia** (red propia o IDEAM) | Lluvia horaria por estación y zonas que cubre | `id_estacion` → `zonas_cubiertas` | Lecturas horarias. Cuando una estación pasa el umbral de una zona, Cauce crea la alerta y el borrador del aviso. **Siguiente paso:** leer las estaciones en línea en vez de por archivo. |
| **Costos de referencia** (Secretaría de Obras / Planeación) | Costo unitario de cada medida | nombre de la intervención | Conjunto *costos*. El plan se presupuesta con la versión vigente. |

## 3. Formatos y estándares

- **API REST** bajo `/api/v1`, JSON, con documentación OpenAPI en `/api/v1/docs`. La lista completa de rutas, con
  sus roles y tipos, está en [`docs/contrato.md`](contrato.md) y en `packages/contrato/src/rutas.ts`.
- **GeoJSON** (RFC 7946) en EPSG:4326 para zonas, cauces e inmuebles (`GET /zonas`, `GET /inmuebles`,
  `GET /publico/zonas.geojson`). Se abre tal cual en QGIS, ArcGIS o cualquier visor web.
- **CSV o XLSX** para cargar tablas. Se aceptan cabeceras con mayúsculas, tildes o espacios, separador coma o punto y
  coma, y coma decimal, porque así sale un archivo exportado de Excel.
- **Resultados:** `GET /resultados.csv` (`id_inmueble`, `puntaje`, `nivel`, `posicion`), igual al archivo
  [`data/resultados/resultados.csv`](../data/resultados/resultados.csv). El plan por zona se exporta como documento
  ([`docs/plan-prevencion.md`](plan-prevencion.md) y "Imprimir plan" en la app).
- **Fechas** en ISO 8601. Errores con código HTTP y un mensaje en español.

## 4. Actualización de datos

- **Cargas versionadas por conjunto.** Cada archivo que se sube (inmuebles, hogares, zonas, eventos o costos) pasa por
  la misma limpieza y queda como una versión nueva, con su reporte de calidad: filas leídas y válidas, y qué se
  corrigió o se marcó (repetidos, coordenadas invertidas, barrios mal escritos, valores imputados, teléfonos sin
  enmascarar).
- **Nada se pisa.** La versión nueva no se usa hasta que alguien la elige; se puede volver a una anterior en cualquier
  momento, y se ve la diferencia entre dos versiones (`GET /cargas/diferencia`).
- **Dos modos.** *Todo el conjunto* reemplaza el inventario (lo que no venga queda retirado); *solo cambios* suma o
  corrige sin retirar nada. El segundo sirve para lo que llega de las visitas de campo y de catastro mes a mes.
- **Frecuencia sugerida:** catastro e inmuebles cada mes o con cada corte catastral; hogares con cada corte de SISBÉN;
  zonas cuando cambie el POT o un estudio de detalle; eventos cada semana; lluvia, cada hora.
- **Trazabilidad:** quedan en la auditoría (`GET /auditoria`), con usuario y fecha, las cargas, los cambios de pesos y
  cortes del modelo, los planes aprobados, los avisos aprobados o descartados y las visitas de campo.

## 5. Canales de notificación

1. Una estación pasa el umbral de lluvia de una zona → Cauce crea la **alerta** y un **borrador** del aviso, con el
   texto redactado por la IA local o por plantilla.
2. **Nada sale sin aprobación:** solo el rol de planeación aprueba, descarta o crea avisos, y queda registrado quién y
   cuándo.
3. Sale por el canal que cada hogar prefiere (`canal_contacto_preferido`) y **solo a los hogares con
   `acepta_notificaciones`**. Los avisos a toda la zona van a un grupo de **Telegram** y por **correo** (Brevo); los
   dos salen de verdad en el prototipo cuando sus variables están configuradas (si no, quedan simulados).
4. **SMS, WhatsApp y llamada** están simulados detrás de un mismo punto de envío, así que conectar un proveedor (un
   operador de SMS o la API de WhatsApp Business) es configurar ese canal, no rehacer el flujo. **Siguiente paso:**
   contratar el proveedor y conectarlo con la línea 123 y el sistema de alertas tempranas de la ciudad.

## 6. Protección de datos personales (Ley 1581 de 2012)

- **Finalidad y minimización.** Los datos de hogares se usan solo para priorizar la prevención y avisar. Del hogar
  entran conteos (personas, menores de 5, adultos mayores, discapacidad), grupo SISBÉN, tenencia, canal preferido y un
  teléfono **enmascarado**; no hay nombres ni documentos. Un teléfono completo que llegue en una carga se enmascara al
  limpiar y queda marcado en el reporte.
- **Acceso por rol.** Hay cuatro roles: consulta pública, planeación, campo y administrador de datos. Cada ruta de la
  API dice qué roles la usan y el servidor lo exige con la sesión. Los hogares y las personas de cada inmueble (cuántas
  son, menores de 5, adultos mayores, discapacidad) no salen de la API ligados a un inmueble, ni siquiera para un
  funcionario: el servidor los usa para calcular y solo entrega totales (`GET /indicadores`, `POST /simulacion`).
- **Consulta pública solo agregada.** Sin cuenta solo se ven, por zona, los inmuebles por nivel, las personas expuestas
  y si hay alerta (`GET /publico/zonas`): ningún inmueble ni ningún hogar.
- **Ficha para la familia.** Se abre con un código o un QR y solo trae su vivienda: dirección aproximada, nivel, por qué,
  qué hacer y los teléfonos de emergencia. Ningún dato de las personas.
- **IA sin datos personales y sin nubes de pago.** El asistente y la redacción usan QVAC, un modelo abierto en un
  servidor de inferencia propio. Al modelo solo llegan cifras agregadas y factores ya calculados por el motor; se
  niega a dar datos de las personas de un inmueble, y si QVAC no responde, sale una plantilla con las mismas cifras.
- **Consentimiento.** Sin `acepta_notificaciones` no se escribe a un hogar.
- **Siguientes pasos para producción:** registrar en la auditoría también cada consulta de hogares; definir tiempos de
  conservación por conjunto; publicar la política de tratamiento y el canal para que las personas consulten, corrijan o
  pidan suprimir sus datos; y firmar los acuerdos de intercambio con catastro y SISBÉN.

## 7. Operación y crecimiento a todo el territorio

- **Despliegue:** un solo servidor con Docker (nginx, API NestJS y Postgres con PostGIS), con `docker compose up -d`.
  Solo nginx publica un puerto; la API y la base quedan dentro de la red interna. Para acceso externo basta un túnel o
  el proxy institucional.
- **Equipo para operarlo:** una persona de datos (cargas mensuales y revisión del reporte de calidad), planeación
  (pesos, presupuesto, aprobar planes y avisos) y el equipo de campo que ya hace visitas. No necesita un equipo de
  desarrollo para el día a día.
- **Escala:** el cálculo es por inmueble y por zona, con funciones puras, así que crecer a toda la ciudad es cargar más
  filas y más polígonos. La base es Postgres con PostGIS, que está hecha para ese volumen de predios y polígonos. Otros
  municipios pueden usar el mismo sistema con sus propias zonas y costos.
