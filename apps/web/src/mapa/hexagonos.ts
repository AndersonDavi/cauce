// Agrupa inmuebles en hexágonos para ver el riesgo de lejos sin una nube de puntos.
// Rejilla de hexágonos "pointy-top" en metros (proyección equirectangular local): suficiente a escala de ciudad.

import type { Feature, FeatureCollection, Inmueble, NivelRiesgo, Poligono, Posicion, ResultadoInmueble, TipoAmenaza } from "@cauce/contrato";

export interface PropsHexagono {
  id: string;
  inmuebles: number;
  criticos: number;
  personas: number;
  /** Puntaje medio del hexágono y su nivel con los cortes actuales. */
  media: number;
  nivel: NivelRiesgo;
  /** Suma de puntajes: cuánto riesgo se concentra (altura en 3D). */
  suma: number;
  tipo: TipoAmenaza;
}

const M_POR_GRADO_LAT = 110_540;

export function hexagonos(
  inmuebles: Inmueble[],
  resultados: Map<string, ResultadoInmueble>,
  visibles: Set<string>,
  nivelDe: (puntaje: number) => NivelRiesgo,
  radioM = 190,
): FeatureCollection<Poligono, PropsHexagono> {
  if (inmuebles.length === 0) return { type: "FeatureCollection", features: [] };
  const lat0 = inmuebles.reduce((s, i) => s + i.latitud, 0) / inmuebles.length;
  const mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const aXY = (lon: number, lat: number) => [lon * mLon, lat * M_POR_GRADO_LAT] as const;
  const aLonLat = (x: number, y: number): Posicion => [x / mLon, y / M_POR_GRADO_LAT];
  const raiz3 = Math.sqrt(3);

  // Coordenadas axiales del hexágono que contiene (x, y), con redondeo cúbico.
  const celda = (x: number, y: number) => {
    const q = ((raiz3 / 3) * x - (1 / 3) * y) / radioM;
    const r = ((2 / 3) * y) / radioM;
    let rx = Math.round(q);
    let rz = Math.round(r);
    const ry = Math.round(-q - r);
    const dx = Math.abs(rx - q);
    const dz = Math.abs(rz - r);
    const dy = Math.abs(ry - (-q - r));
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dz >= dy) rz = -rx - ry;
    return [rx, rz] as const;
  };

  const grupos = new Map<string, { q: number; r: number; inm: Inmueble[] }>();
  for (const inm of inmuebles) {
    if (!visibles.has(inm.id_inmueble)) continue;
    const [x, y] = aXY(inm.longitud, inm.latitud);
    const [q, r] = celda(x, y);
    const clave = `${q},${r}`;
    const g = grupos.get(clave) ?? { q, r, inm: [] };
    g.inm.push(inm);
    grupos.set(clave, g);
  }

  const features: Feature<Poligono, PropsHexagono>[] = [];
  for (const [clave, g] of grupos) {
    const cx = radioM * raiz3 * (g.q + g.r / 2);
    const cy = radioM * 1.5 * g.r;
    // Un poco más chico que la celda: deja una junta entre hexágonos.
    const anillo: Posicion[] = [];
    for (let k = 0; k <= 6; k++) {
      const a = (Math.PI / 180) * (60 * (k % 6) - 30);
      anillo.push(aLonLat(cx + radioM * 0.92 * Math.cos(a), cy + radioM * 0.92 * Math.sin(a)));
    }
    let suma = 0;
    let criticos = 0;
    let personas = 0;
    const porTipo = new Map<TipoAmenaza, number>();
    for (const inm of g.inm) {
      const r = resultados.get(inm.id_inmueble);
      suma += r?.puntaje ?? 0;
      if (r?.nivel === "critico") criticos++;
      personas += inm.num_personas;
      porTipo.set(inm.tipo_amenaza, (porTipo.get(inm.tipo_amenaza) ?? 0) + 1);
    }
    const media = suma / g.inm.length;
    const tipo = [...porTipo.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    features.push({
      type: "Feature",
      id: clave,
      geometry: { type: "Polygon", coordinates: [anillo] },
      properties: { id: clave, inmuebles: g.inm.length, criticos, personas, media: Math.round(media * 10) / 10, nivel: nivelDe(media), suma: Math.round(suma), tipo },
    });
  }
  return { type: "FeatureCollection", features };
}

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

/** Un punto por zona (centro del polígono de amenaza alta) para su etiqueta. */
export function etiquetasZonas(zonas: { features: { geometry: { type: string; coordinates: unknown }; properties: { id_zona: string; nombre_zona: string; tipo_amenaza: TipoAmenaza; elemento: string; nivel_amenaza: string | null } }[] }) {
  const features = zonas.features
    .filter((f) => f.properties.elemento === "zona" && f.properties.nivel_amenaza === "alta" && f.geometry.type === "Polygon")
    .map((f) => {
      const anillo = (f.geometry.coordinates as Posicion[][])[0]!;
      const n = anillo.length - 1 || 1;
      const lon = anillo.slice(0, n).reduce((s, p) => s + p[0], 0) / n;
      const lat = anillo.slice(0, n).reduce((s, p) => s + p[1], 0) / n;
      const nombre = f.properties.nombre_zona.replace(/^(Inundación ribereña|Inundación|Ladera|Cobertura vegetal)\s+/, "");
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [lon, lat] as Posicion },
        properties: { id_zona: f.properties.id_zona, nombre, tipo_amenaza: f.properties.tipo_amenaza },
      };
    });
  return { type: "FeatureCollection" as const, features };
}
