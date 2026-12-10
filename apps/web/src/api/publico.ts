// Consulta pública (sin cuenta): solo agregados por zona y los polígonos de amenaza; nunca inmuebles ni hogares
// (Ley 1581). Con la API van GET /publico/zonas y GET /publico/zonas.geojson, sin token. Con los datos de ejemplo el
// resumen se arma en el navegador con la misma forma.

import { NIVELES, PREFIJO_API, protegerResumenZona, type Inmueble, type NivelRiesgo, type ResumenZonaPublico, type ZonasGeoJSON } from "@cauce/contrato";

export interface DatosPublicos {
  resumen: ResumenZonaPublico[];
  zonas: ZonasGeoJSON;
}

async function publica<T>(ruta: string): Promise<T> {
  const r = await fetch(`${PREFIJO_API}${ruta}`);
  if (!r.ok) throw new Error(`${r.status} en ${ruta}`);
  return (await r.json()) as T;
}

export async function cargarPublico(): Promise<DatosPublicos> {
  const [resumen, zonas] = await Promise.all([publica<ResumenZonaPublico[]>("/publico/zonas"), publica<ZonasGeoJSON>("/publico/zonas.geojson")]);
  return { resumen, zonas };
}

/** El mismo resumen de GET /publico/zonas, armado con los datos de ejemplo y protegido igual que en la API. */
export function resumenPublico(zonas: ZonasGeoJSON, inmuebles: Inmueble[], nivelDe: (id: string) => NivelRiesgo | undefined): ResumenZonaPublico[] {
  const vacio = () => Object.fromEntries(NIVELES.map((n) => [n, 0])) as Record<NivelRiesgo, number>;
  const porZona = new Map<string, Omit<ResumenZonaPublico, "inmuebles_por_nivel"> & { inmuebles_por_nivel: Record<NivelRiesgo, number> }>();
  for (const f of zonas.features) {
    const p = f.properties;
    if (!porZona.has(p.id_zona))
      porZona.set(p.id_zona, { id_zona: p.id_zona, nombre_zona: p.nombre_zona, tipo_amenaza: p.tipo_amenaza, localidad: p.localidad, barrios: p.barrios ?? [], inmuebles_por_nivel: vacio(), personas_expuestas: 0, alerta_activa: false });
  }
  for (const inm of inmuebles) {
    const z = porZona.get(inm.id_zona);
    const nivel = nivelDe(inm.id_inmueble);
    if (!z || !nivel) continue;
    z.inmuebles_por_nivel[nivel]++;
    z.personas_expuestas += inm.num_personas;
  }
  return [...porZona.values()].map(protegerResumenZona);
}

/** Un conteo publicado: null es «entre 1 y 4». Para proporciones y orden cuenta como 2,5. */
export const aproximado = (n: number | null) => n ?? 2.5;

/**
 * Riesgo agregado de una zona para la consulta pública: la parte de sus inmuebles en nivel crítico o alto. Va en
 * proporción, no en número, para que una zona grande con riesgo moderado no se vea peor que una pequeña muy crítica.
 * Los tramos reparten las 14 zonas del sample en 3 / 5 / 3 / 3.
 */
export const TRAMOS_ZONA = [
  { nivel: "critico", desde: 0.55, etiqueta: "Muy alto" },
  { nivel: "alto", desde: 0.42, etiqueta: "Alto" },
  { nivel: "medio", desde: 0.3, etiqueta: "Medio" },
  { nivel: "bajo", desde: 0, etiqueta: "Bajo" },
] as const satisfies readonly { nivel: NivelRiesgo; desde: number; etiqueta: string }[];

export function tramoZona(z: ResumenZonaPublico): (typeof TRAMOS_ZONA)[number] {
  const n = z.inmuebles_por_nivel;
  const total = NIVELES.reduce((s, k) => s + aproximado(n[k]), 0);
  const parte = total ? (aproximado(n.critico) + aproximado(n.alto)) / total : 0;
  return TRAMOS_ZONA.find((t) => parte >= t.desde)!;
}
