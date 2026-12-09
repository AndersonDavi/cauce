# Datos

Solo se usa el sample entregado por la organización (`data/sample/`). **Todo es sintético:** barrios, zonas,
inmuebles, hogares y eventos son inventados y no representan ningún mapa oficial de amenaza. Coordenadas en WGS84
(EPSG:4326), UTF-8, separador coma. Cualquier dato abierto que se agregue (por ejemplo, el relieve para el mapa 3D) se
cita aquí.

Fuentes abiertas que usa el mapa (solo como fondo, no entran al cálculo):

- Mapa base y edificios en 3D: OpenFreeMap (datos de OpenStreetMap, esquema OpenMapTiles).
- Relieve: Terrain Tiles de Mapzen en AWS Open Data (`elevation-tiles-prod`, codificación terrarium).
- Imágenes de satélite: Esri World Imagery (Esri, Maxar, Earthstar Geographics).

## Archivos

| Archivo | Filas | Contenido |
| --- | --- | --- |
| `inmuebles.csv` | 915 (910 + 5 duplicados) | Ubicación, zona, amenaza del sitio, vulnerabilidad física y exposición |
| `hogares.csv` | 1.220 | Composición, SISBÉN, tenencia, canal de contacto, teléfono enmascarado, `acepta_notificaciones` |
| `zonas_amenaza.geojson` | 35 | 14 zonas: polígono `alta` (interior) y `media` (exterior) por zona, y 7 cauces |
| `eventos_historicos.csv` | 140 | Emergencias 2015-2026 por zona, con lluvia de 24 h y afectación |
| `estaciones_lluvia.csv` | 4 | Estaciones y zonas que cubren |
| `lluvia_horaria_sep2026.csv` | 2.880 | Lluvia hora a hora por estación, septiembre de 2026 |
| `costos_referencia.csv` | 8 | Costos ficticios de intervenciones |
| `diccionario_de_datos.csv` | | Descripción de cada campo |

Relaciones: `inmuebles.id_zona` → zonas y eventos; `hogares.id_inmueble` → inmuebles; `estaciones.zonas_cubiertas` →
zonas. `nivel_amenaza` describe el sitio, **no es el riesgo**.

Zonas: 7 de inundación (ZI-01 a ZI-07), 5 de deslizamiento (ZD-01 a ZD-05) y 2 de incendio de cobertura vegetal (ZF-01 y
ZF-02). Umbrales de lluvia entre 20 y 40 mm/h; las de incendio no tienen umbral.

## Errores del sample y cómo se tratan

Verificado contra el archivo:

| Hallazgo | Cantidad | Tratamiento |
| --- | --- | --- |
| Filas duplicadas (idénticas) | 5 | Se conserva una por `id_inmueble` (quedan 910) |
| Latitud y longitud invertidas | 3: INM-00067, INM-00142, INM-00259 | Latitud fuera del rango de la ciudad (negativa) → se intercambian y se verifica que el punto caiga en su zona |
| Barrio en MAYÚSCULAS | 6 filas, 5 nombres | Se normaliza contra la lista de barrios de `zonas_amenaza.geojson`, sin tildes ni mayúsculas. Ojo: pasar a "Title Case" no basta ("Villa Del Sol" ≠ "Villa del Sol") |
| `material_predominante` vacío | 15 | "Sin dato", imputado con la moda de su zona y marcado `material_imputado` |
| `estado_estructural` vacío | 22 | "Sin dato", imputado con la moda de su zona y marcado `estado_imputado` |
| Construcción de 2026 en zona de amenaza | 41 (30 sin visita técnica) | No se corrige: es un hallazgo. Se marcan `construccion_nueva` y van a la medida "vigilar y controlar la ocupación" |

Cada carga genera un `ReporteCalidad` (ver `packages/contrato/src/calidad.ts`) con estos hallazgos, los ids afectados y
la acción tomada, que se muestra en la app.

## Privacidad

`hogares.csv` es dato personal protegido (Ley 1581 de 2012), aunque sea sintético y el teléfono venga enmascarado:

- Solo lo ven los roles de funcionario. La vista pública recibe agregados por zona o barrio.
- Mensajes a un hogar solo si `acepta_notificaciones = true`. Las alertas generales por zona no tienen esa restricción.
