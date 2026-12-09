// Geometrías derivadas para el mapa: huellas de los inmuebles (cajas en 3D) y puntos de etiqueta de las zonas.

import type { FeatureCollection, Inmueble, NivelRiesgo, Poligono, Posicion, ResultadoInmueble, TipoAmenaza } from "@cauce/contrato";

const M_POR_GRADO_LAT = 110_540;

/** Huella cuadrada de cada inmueble (lado según área por piso) para extruirlo en 3D. */
export function huellas(
  inmuebles: Inmueble[],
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
