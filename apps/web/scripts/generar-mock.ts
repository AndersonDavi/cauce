// Genera los datos de ejemplo del modo mock (apps/web/public/mock) a partir del sample.
// Limpieza DESECHABLE: cuando la carga del back (issue #2) esté lista, el mock se genera con la suya y esto se borra.
// Uso: npx tsx apps/web/scripts/generar-mock.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Carga, EstacionLluvia, LecturaLluvia, Poligono, ZonasGeoJSON } from "@cauce/contrato";
import { limpiarCostos, limpiarEventos, limpiarHogares, limpiarZonas } from "../src/carga/conjuntos";
import { dentro, leerCsv, limpiarInmuebles, lista, numero, texto } from "../src/carga/limpieza";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const SAMPLE = join(RAIZ, "data", "sample");
const SALIDA = join(RAIZ, "apps", "web", "public", "mock");

// ---------- CSV ----------

const leer = (archivo: string) => leerCsv(readFileSync(join(SAMPLE, archivo), "utf8"));

// ---------- Zonas ----------

const zonas: ZonasGeoJSON = limpiarZonas(readFileSync(join(SAMPLE, "zonas_amenaza.geojson"), "utf8")).datos;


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

const hogares = limpiarHogares(leer("hogares.csv"), inmuebles).datos;
const eventos = limpiarEventos(leer("eventos_historicos.csv"), zonas).datos;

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

const costos = limpiarCostos(leer("costos_referencia.csv")).datos;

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
