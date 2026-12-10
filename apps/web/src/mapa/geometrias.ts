// Geometrías derivadas para el mapa: huellas de los inmuebles (cajas en 3D), puntos de etiqueta de las zonas y el contorno
// de lo que cubren los filtros de zona, localidad o barrio.

import type { FeatureCollection, InmuebleMapa, Linea, NivelRiesgo, Poligono, Posicion, ResultadoInmueble, TipoAmenaza, ZonasGeoJSON } from "@cauce/contrato";

const M_POR_GRADO_LAT = 110_540;

/** Huella cuadrada de cada inmueble (lado según área por piso) para extruirlo en 3D. */
export function huellas(
  inmuebles: InmuebleMapa[],
  resultados: Map<string, ResultadoInmueble>,
  visibles: Set<string>,
): FeatureCollection<Poligono, { id: string; nivel: NivelRiesgo; alto: number; visible: 0 | 1 }> {
  return {
    type: "FeatureCollection",
    features: inmuebles.map((inm) => {
      // Proporcional al área por piso, exagerado ×1,6 para que se lea junto a los edificios reales.
      const lado = 1.6 * Math.min(14, Math.max(7, Math.sqrt(inm.area_construida_m2 / Math.max(1, inm.num_pisos))));
      const dLat = lado / 2 / M_POR_GRADO_LAT;
      const dLon = lado / 2 / (111_320 * Math.cos((inm.latitud * Math.PI) / 180));
      const [x, y] = [inm.longitud, inm.latitud];
      return {
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [[[x - dLon, y - dLat], [x + dLon, y - dLat], [x + dLon, y + dLat], [x - dLon, y + dLat], [x - dLon, y - dLat]]] },
        properties: { id: inm.id_inmueble, nivel: resultados.get(inm.id_inmueble)?.nivel ?? "bajo", alto: 4 * Math.max(1, inm.num_pisos) + 2, visible: visibles.has(inm.id_inmueble) ? 1 : 0 },
      };
    }),
  };
}

/**
 * Un punto por zona para su etiqueta: el vértice más al norte del polígono de amenaza media (el exterior). La etiqueta
 * se ancla por debajo de ese punto, así queda sobre el borde de la zona y no tapa el mapa de calor.
 */
export function etiquetasZonas(zonas: { features: { geometry: { type: string; coordinates: unknown }; properties: { id_zona: string; nombre_zona: string; tipo_amenaza: TipoAmenaza; elemento: string; nivel_amenaza: string | null } }[] }) {
  const features = zonas.features
    .filter((f) => f.properties.elemento === "zona" && f.properties.nivel_amenaza === "media" && f.geometry.type === "Polygon")
    .map((f) => {
      const anillo = (f.geometry.coordinates as Posicion[][])[0]!;
      const norte = anillo.reduce((a, p) => (p[1] > a[1] ? p : a), anillo[0]!);
      const nombre = f.properties.nombre_zona.replace(/^(Inundación ribereña|Inundación|Ladera|Cobertura vegetal)\s+/, "");
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: norte },
        properties: { id_zona: f.properties.id_zona, nombre, tipo_amenaza: f.properties.tipo_amenaza },
      };
    });
  return { type: "FeatureCollection" as const, features };
}

/** Centro de cada zona (promedio de los vértices de su polígono): donde va el punto de riesgo de la vista pública. */
export function centrosZonas(zonas: Parameters<typeof etiquetasZonas>[0]) {
  const features = zonas.features
    .filter((f) => f.properties.elemento === "zona" && f.properties.nivel_amenaza === "media" && f.geometry.type === "Polygon")
    .map((f) => {
      const anillo = (f.geometry.coordinates as Posicion[][])[0]!.slice(0, -1);
      const x = anillo.reduce((s, p) => s + p[0], 0) / anillo.length;
      const y = anillo.reduce((s, p) => s + p[1], 0) / anillo.length;
      return { type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [x, y] }, properties: { id_zona: f.properties.id_zona } };
    });
  return { type: "FeatureCollection" as const, features };
}

// ---------- Contorno de la selección ----------

const M_POR_GRADO_LON_EN_ECUADOR = 111_320;
/** Puntos con que se aproxima el círculo de relleno alrededor de cada vértice del casco. */
const PASOS_CIRCULO = 16;

/** Casco convexo (cadena monótona de Andrew) en sentido antihorario y sin repetir el primer punto. Con menos de 3 puntos distintos devuelve los que haya. */
export function cascoConvexo(puntos: Posicion[]): Posicion[] {
  const orden = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((p, i, v) => i === 0 || p[0] !== v[i - 1]![0] || p[1] !== v[i - 1]![1]);
  if (orden.length < 3) return orden;
  const giro = (o: Posicion, a: Posicion, b: Posicion) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const mitad = (v: Posicion[]) => {
    const h: Posicion[] = [];
    for (const p of v) {
      while (h.length >= 2 && giro(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...mitad(orden), ...mitad([...orden].reverse())];
}

/**
 * Casco convexo de los puntos ensanchado `margenM` metros: es el casco de un círculo alrededor de cada vértice del casco
 * (suma de Minkowski), con la longitud corregida por la latitud para que el margen sea el mismo hacia todos lados.
 * Devuelve un anillo cerrado, o null sin puntos.
 */
export function cascoConMargen(puntos: Posicion[], margenM: number): Posicion[] | null {
  if (puntos.length === 0) return null;
  const vertices = cascoConvexo(puntos);
  const lat0 = vertices.reduce((s, p) => s + p[1], 0) / vertices.length;
  const dLat = margenM / M_POR_GRADO_LAT;
  const dLon = margenM / (M_POR_GRADO_LON_EN_ECUADOR * Math.cos((lat0 * Math.PI) / 180));
  const alrededor: Posicion[] = [];
  for (const [x, y] of vertices) {
    for (let k = 0; k < PASOS_CIRCULO; k++) {
      const a = (2 * Math.PI * k) / PASOS_CIRCULO;
      alrededor.push([x + dLon * Math.cos(a), y + dLat * Math.sin(a)]);
    }
  }
  const anillo = cascoConvexo(alrededor);
  return [...anillo, anillo[0]!];
}

export interface SeleccionZona {
  localidad: string;
  barrio: string;
  id_zona: string;
}

/** Holgura del contorno de una localidad o un barrio alrededor de sus zonas. */
export const MARGEN_CONTORNO_M = 60;

const vertices = (g: ZonasGeoJSON["features"][number]["geometry"]): Posicion[] => (g.type === "Polygon" ? g.coordinates.flat() : g.coordinates);

/**
 * Línea que delimita lo que cubre la selección, o una colección vacía sin filtro de zona, localidad ni barrio:
 * - zona: el borde exterior de su polígono de amenaza media (si hubiera varios polígonos, el casco de todos);
 * - localidad y/o barrio, sin zona: el casco convexo, con 60 m de holgura, de los polígonos de las zonas que pertenecen
 *   a esa localidad y a ese barrio. Si ninguna zona lo declara, se usan las `respaldo` (las que tienen inmuebles que pasan los filtros).
 */
export function contornoSeleccion(zonas: ZonasGeoJSON, sel: SeleccionZona, respaldo: Set<string> | null = null): FeatureCollection<Linea, { origen: "zona" | "area" }> {
  const vacio: FeatureCollection<Linea, { origen: "zona" | "area" }> = { type: "FeatureCollection", features: [] };
  const linea = (coordinates: Posicion[], origen: "zona" | "area") => ({ type: "FeatureCollection" as const, features: [{ type: "Feature" as const, geometry: { type: "LineString" as const, coordinates }, properties: { origen } }] });
  const poligonos = zonas.features.filter((f) => f.properties.elemento === "zona" && f.geometry.type === "Polygon");

  if (sel.id_zona) {
    const propios = poligonos.filter((f) => f.properties.id_zona === sel.id_zona);
    const exteriores = propios.filter((f) => f.properties.nivel_amenaza === "media");
    const usados = exteriores.length ? exteriores : propios;
    if (usados.length === 0) return vacio;
    if (usados.length === 1) return linea((usados[0]!.geometry as Poligono).coordinates[0]!, "zona");
    const casco = cascoConMargen(usados.flatMap((f) => vertices(f.geometry)), 0)!;
    return linea(casco, "zona");
  }

  if (!sel.localidad && !sel.barrio) return vacio;
  const pertenece = (f: (typeof poligonos)[number]) => (!sel.localidad || f.properties.localidad === sel.localidad) && (!sel.barrio || f.properties.barrios.includes(sel.barrio));
  let delArea = poligonos.filter(pertenece);
  if (delArea.length === 0 && respaldo) delArea = poligonos.filter((f) => respaldo.has(f.properties.id_zona));
  const casco = cascoConMargen(delArea.flatMap((f) => vertices(f.geometry)), MARGEN_CONTORNO_M);
  return casco ? linea(casco, "area") : vacio;
}
