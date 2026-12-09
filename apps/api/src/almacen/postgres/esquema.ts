// Esquema del almacén en Postgres. Se ejecuta completo en cada arranque: todo es idempotente.

/** Tablas e índices. Los nombres van sin esquema: los resuelve el search_path de la conexión. */
export const ESQUEMA_SQL = `
-- Siempre en public, aunque las tablas vivan en otro esquema: así la comparten todos y no se va al borrar uno.
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;

-- Una fila por carga, en orden de llegada. Las filas no se modifican ni se borran: son el rastro de auditoría.
CREATE TABLE IF NOT EXISTS cargas (
  orden     BIGSERIAL PRIMARY KEY,
  id_carga  TEXT NOT NULL UNIQUE,
  conjunto  TEXT NOT NULL,
  estado    TEXT NOT NULL,
  fecha     TIMESTAMPTZ NOT NULL,
  usuario   TEXT NOT NULL,
  carga     JSONB NOT NULL,
  datos     JSONB -- nulo si la carga quedó con errores
);
CREATE INDEX IF NOT EXISTS cargas_vigente_idx ON cargas (conjunto, orden DESC) WHERE estado = 'lista' AND datos IS NOT NULL;

-- Pesos y cortes del modelo: una sola fila.
CREATE TABLE IF NOT EXISTS parametros_modelo (
  id          BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  parametros  JSONB NOT NULL,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Geometrías de cada versión, para consultas espaciales y para abrir los datos desde QGIS.
CREATE TABLE IF NOT EXISTS inmuebles_geo (
  id          BIGSERIAL PRIMARY KEY,
  id_carga    TEXT NOT NULL REFERENCES cargas (id_carga),
  id_inmueble TEXT NOT NULL,
  id_zona     TEXT NOT NULL,
  geom        geometry(Point, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS inmuebles_geo_geom_idx ON inmuebles_geo USING GIST (geom);
CREATE INDEX IF NOT EXISTS inmuebles_geo_carga_idx ON inmuebles_geo (id_carga);

CREATE TABLE IF NOT EXISTS zonas_geo (
  id            BIGSERIAL PRIMARY KEY,
  id_carga      TEXT NOT NULL REFERENCES cargas (id_carga),
  id_zona       TEXT NOT NULL,
  elemento      TEXT NOT NULL,
  nivel_amenaza TEXT, -- nulo en el cauce
  geom          geometry(Geometry, 4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS zonas_geo_geom_idx ON zonas_geo USING GIST (geom);
CREATE INDEX IF NOT EXISTS zonas_geo_carga_idx ON zonas_geo (id_carga);
`;

/** Un punto por inmueble de la versión, a partir de los datos que ya quedaron guardados en la carga. */
export const MATERIALIZAR_INMUEBLES_SQL = `
INSERT INTO inmuebles_geo (id_carga, id_inmueble, id_zona, geom)
SELECT c.id_carga, x.id_inmueble, x.id_zona, ST_SetSRID(ST_MakePoint(x.longitud, x.latitud), 4326)
FROM cargas c, jsonb_to_recordset(c.datos) AS x(id_inmueble TEXT, id_zona TEXT, latitud DOUBLE PRECISION, longitud DOUBLE PRECISION)
WHERE c.id_carga = $1 AND x.latitud IS NOT NULL AND x.longitud IS NOT NULL
`;

/** Una geometría por elemento de zona (polígonos alta y media, y el cauce). */
export const MATERIALIZAR_ZONAS_SQL = `
INSERT INTO zonas_geo (id_carga, id_zona, elemento, nivel_amenaza, geom)
SELECT c.id_carga, f->'properties'->>'id_zona', f->'properties'->>'elemento', f->'properties'->>'nivel_amenaza',
       ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'), 4326)
FROM cargas c, jsonb_array_elements(c.datos->'features') AS f
WHERE c.id_carga = $1 AND jsonb_typeof(f->'geometry') = 'object'
`;
