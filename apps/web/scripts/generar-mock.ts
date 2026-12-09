// Genera los datos de ejemplo del modo mock (apps/web/public/mock) a partir del sample.
// Limpieza DESECHABLE: cuando la carga del back (issue #2) esté lista, el mock se genera con la suya y esto se borra.
// Uso: npx tsx apps/web/scripts/generar-mock.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Carga, CostoReferencia, ElementoZona, EstacionLluvia, EventoHistorico, Hogar, LecturaLluvia, Poligono, ZonasGeoJSON } from "@cauce/contrato";
import { booleano, clave, dentro, entero, leerCsv, limpiarInmuebles, lista, numero, texto } from "../src/carga/limpieza";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const SAMPLE = join(RAIZ, "data", "sample");
const SALIDA = join(RAIZ, "apps", "web", "public", "mock");

// ---------- CSV ----------

const leer = (archivo: string) => leerCsv(readFileSync(join(SAMPLE, archivo), "utf8"));

// ---------- Zonas ----------

const crudoZonas = JSON.parse(readFileSync(join(SAMPLE, "zonas_amenaza.geojson"), "utf8")) as {
  features: { type: "Feature"; geometry: ZonasGeoJSON["features"][number]["geometry"]; properties: Record<string, unknown> }[];
};

const zonas: ZonasGeoJSON = {
  type: "FeatureCollection",
  features: crudoZonas.features.map((f) => {
    const p = f.properties;
    const props = {
      id_zona: String(p.id_zona),
      nombre_zona: String(p.nombre_zona),
      tipo_amenaza: p.tipo_amenaza,
      fuente: String(p.fuente),
      localidad: String(p.localidad),
      barrios: lista(String(p.barrios ?? "")),
      umbral_lluvia_mm_h: p.umbral_lluvia_mm_h == null ? null : Number(p.umbral_lluvia_mm_h),
      elemento: p.elemento,
      nivel_amenaza: p.nivel_amenaza ?? null,
    } as ElementoZona;
    return { type: "Feature", id: `${props.id_zona}-${props.elemento}-${props.nivel_amenaza ?? "cauce"}`, geometry: f.geometry, properties: props };
  }),
};

/** Nombre oficial de cada barrio según las zonas, indexado sin tildes ni mayúsculas. */
const barriosOficiales = new Map<string, string>();
for (const f of zonas.features) for (const b of f.properties.barrios) barriosOficiales.set(clave(b), b);

function poligonoMedio(id_zona: string): Poligono | undefined {
  const f = zonas.features.find((z) => z.properties.id_zona === id_zona && z.properties.elemento === "zona" && z.properties.nivel_amenaza === "media");
  return f?.geometry.type === "Polygon" ? f.geometry : undefined;
}

// ---------- Inmuebles ----------

const crudoInmuebles = leer("inmuebles.csv");
const { inmuebles, hallazgos } = limpiarInmuebles(crudoInmuebles, zonas);

// Control: la amenaza baja queda fuera de los polígonos por diseño; alta y media deberían caer dentro.
const fuera = inmuebles.filter((i) => {
  const p = poligonoMedio(i.id_zona);
  return i.nivel_amenaza !== "baja" && p ? !dentro([i.longitud, i.latitud], p) : false;
});

// ---------- Resto de tablas ----------

const hogares: Hogar[] = leer("hogares.csv").map((r) => ({
  id_hogar: texto(r.id_hogar),
  id_inmueble: texto(r.id_inmueble),
  num_personas: entero(r.num_personas),
  menores_5: entero(r.menores_5),
  adultos_mayores: entero(r.adultos_mayores),
  personas_discapacidad: entero(r.personas_discapacidad),
  jefe_hogar_sexo: texto(r.jefe_hogar_sexo) as Hogar["jefe_hogar_sexo"],
  jefe_hogar_rango_edad: texto(r.jefe_hogar_rango_edad) as Hogar["jefe_hogar_rango_edad"],
  grupo_sisben: texto(r.grupo_sisben) as Hogar["grupo_sisben"],
  tenencia: texto(r.tenencia) as Hogar["tenencia"],
  canal_contacto_preferido: texto(r.canal_contacto_preferido) as Hogar["canal_contacto_preferido"],
  telefono_enmascarado: texto(r.telefono_enmascarado),
  acepta_notificaciones: booleano(r.acepta_notificaciones) ?? false,
}));

const eventos: EventoHistorico[] = leer("eventos_historicos.csv").map((r) => ({
  id_evento: texto(r.id_evento),
  fecha: texto(r.fecha),
  tipo_evento: texto(r.tipo_evento),
  id_zona: texto(r.id_zona),
  barrio: barriosOficiales.get(clave(texto(r.barrio))) ?? texto(r.barrio),
  latitud: numero(r.latitud) ?? 0,
  longitud: numero(r.longitud) ?? 0,
  lluvia_mm_24h: numero(r.lluvia_mm_24h) ?? 0,
  viviendas_afectadas: entero(r.viviendas_afectadas),
  viviendas_destruidas: entero(r.viviendas_destruidas),
  personas_afectadas: entero(r.personas_afectadas),
  personas_heridas: entero(r.personas_heridas),
  atendido_por: texto(r.atendido_por),
}));

const estaciones: EstacionLluvia[] = leer("estaciones_lluvia.csv").map((r) => ({
  id_estacion: texto(r.id_estacion),
  nombre: texto(r.nombre),
  latitud: numero(r.latitud) ?? 0,
  longitud: numero(r.longitud) ?? 0,
  zonas_cubiertas: lista(r.zonas_cubiertas),
}));

const lluvia: LecturaLluvia[] = leer("lluvia_horaria_sep2026.csv").map((r) => ({
  id_estacion: texto(r.id_estacion),
  fecha_hora: texto(r.fecha_hora),
  lluvia_mm: numero(r.lluvia_mm) ?? 0,
}));

const costos: CostoReferencia[] = leer("costos_referencia.csv").map((r) => ({
  intervencion: texto(r.intervencion),
  unidad: texto(r.unidad),
  costo_referencia_cop: numero(r.costo_referencia_cop) ?? 0,
}));

// ---------- Carga y salida ----------

const carga: Carga = {
  id_carga: "carga-001",
  fecha: "2026-12-09T10:00:00-05:00",
  usuario: "datos.demo",
  estado: "lista",
  inmuebles: inmuebles.length,
  hogares: hogares.length,
  reporte: {
    archivo: "inmuebles.csv",
    filas_leidas: crudoInmuebles.length,
    filas_validas: inmuebles.length,
    hallazgos,
  },
};

mkdirSync(SALIDA, { recursive: true });
const salida: Record<string, unknown> = { zonas, inmuebles, hogares, eventos, estaciones, lluvia, costos, carga };
for (const [nombre, datos] of Object.entries(salida)) {
  writeFileSync(join(SALIDA, `${nombre}.json`), JSON.stringify(datos));
}

console.log(`Inmuebles: ${crudoInmuebles.length} leídos, ${inmuebles.length} válidos. Hogares: ${hogares.length}.`);
for (const h of carga.reporte.hallazgos) console.log(`  ${h.tipo}: ${h.cantidad}`);
console.log(`Amenaza alta o media fuera de su zona:${fuera.length}${fuera.length ? ` → ${fuera.slice(0, 10).map((i) => i.id_inmueble).join(", ")}` : ""}`);
console.log(`Salida: ${SALIDA}`);
