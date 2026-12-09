// Única puerta del front a los datos. VITE_API=mock lee apps/web/public/mock; VITE_API=real llama a /api/v1.
// Las pantallas no saben de dónde vienen los datos.

import {
  PREFIJO_API,
  type Carga,
  type CostoReferencia,
  type EstacionLluvia,
  type EventoHistorico,
  type Hogar,
  type Inmueble,
  type InmueblesGeoJSON,
  type LecturaLluvia,
  type ResultadoInmueble,
  type ZonasGeoJSON,
  PARAMETROS_POR_DEFECTO,
} from "@cauce/contrato";
import { calcularRiesgo } from "@cauce/motor";
import { fusionarCambios, leerCsv, limpiarInmuebles } from "../carga/limpieza";

export const MODO: "mock" | "real" = import.meta.env.VITE_API === "real" ? "real" : "mock";

export interface DatosApp {
  zonas: ZonasGeoJSON;
  inmuebles: Inmueble[];
  eventos: EventoHistorico[];
  costos: CostoReferencia[];
  estaciones: EstacionLluvia[];
  lluvia: LecturaLluvia[];
  carga: Carga;
  /** Resultados oficiales de la carga (con los pesos por defecto). El front solo los repondera o simula. */
  resultadosBase: ResultadoInmueble[];
}

async function json<T>(url: string): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(cuerpo?.error ?? `${r.status} al pedir ${url}`);
  }
  return (await r.json()) as T;
}

/** Hogares del modo mock: el navegador hace de servidor y los necesita para puntuar una carga nueva. */
let hogaresMock: Hogar[] = [];

async function cargarMock(): Promise<DatosApp> {
  const base = `${import.meta.env.BASE_URL}mock/`;
  const [zonas, inmuebles, hogares, eventos, costos, estaciones, lluvia, carga] = await Promise.all([
    json<ZonasGeoJSON>(`${base}zonas.json`),
    json<Inmueble[]>(`${base}inmuebles.json`),
    json<Hogar[]>(`${base}hogares.json`),
    json<EventoHistorico[]>(`${base}eventos.json`),
    json<CostoReferencia[]>(`${base}costos.json`),
    json<EstacionLluvia[]>(`${base}estaciones.json`),
    json<LecturaLluvia[]>(`${base}lluvia.json`),
    json<Carga>(`${base}carga.json`),
  ]);
  // Solo en mock el navegador calcula con los hogares, haciendo de servidor. En real nunca los recibe.
  hogaresMock = hogares;
  const resultadosBase = calcularRiesgo({ inmuebles, hogares, zonas, eventos }, PARAMETROS_POR_DEFECTO);
  return { zonas, inmuebles, eventos, costos, estaciones, lluvia, carga, resultadosBase };
}

async function cargarReal(): Promise<DatosApp> {
  const api = (ruta: string) => `${PREFIJO_API}${ruta}`;
  const [zonas, inmueblesGeo, eventos, costos, estaciones, lluvia, cargas, resultadosBase] = await Promise.all([
    json<ZonasGeoJSON>(api("/zonas")),
    json<InmueblesGeoJSON>(api("/inmuebles")),
    json<EventoHistorico[]>(api("/eventos")),
    json<CostoReferencia[]>(api("/costos")),
    json<EstacionLluvia[]>(api("/lluvia/estaciones")),
    json<LecturaLluvia[]>(api("/lluvia")),
    json<Carga[]>(api("/cargas")),
    json<ResultadoInmueble[]>(api("/resultados")),
  ]);
  const carga = cargas.filter((c) => c.estado === "lista").at(-1);
  if (!carga) throw new Error("Todavía no hay una carga de datos lista");
  return { zonas, inmuebles: inmueblesGeo.features.map((f) => f.properties), eventos, costos, estaciones, lluvia, carga, resultadosBase };
}

export const cargarDatos = (): Promise<DatosApp> => (MODO === "real" ? cargarReal() : cargarMock());

// ---------- Cargas ----------

/** Una versión de los datos. En mock trae también sus inmuebles, para comparar versiones y poder usarla. */
export interface VersionCarga {
  carga: Carga;
  inmuebles: Inmueble[] | null;
}

/**
 * Cómo se toma un archivo:
 * - "completo": es el inventario entero; lo que no venga se considera retirado.
 * - "cambios": solo trae inmuebles nuevos o corregidos; se mezclan con la versión vigente y no se retira ninguno.
 */
export type ModoCarga = "completo" | "cambios";

/** Historial de cargas: en real lo da el servidor; en mock vive en la sesión del navegador. */
export async function listarCargas(): Promise<Carga[]> {
  return json<Carga[]>(`${PREFIJO_API}/cargas`);
}

/**
 * Sube un archivo de inmuebles. En real va a POST /cargas (CSV o XLSX) y el servidor limpia y puntúa. En mock la
 * limpieza corre en el navegador con el mismo código que generó los datos de ejemplo (solo CSV).
 */
export async function subirCarga(
  archivo: File,
  modo: ModoCarga,
  vigentes: Inmueble[],
  zonas: ZonasGeoJSON,
  usuario: string,
  numeroCarga: number,
): Promise<VersionCarga> {
  if (MODO === "real") {
    const cuerpo = new FormData();
    cuerpo.append("archivo", archivo);
    cuerpo.append("modo", modo);
    const token = localStorage.getItem("cauce.token");
    const r = await fetch(`${PREFIJO_API}/cargas`, { method: "POST", body: cuerpo, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!r.ok) {
      const error = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new Error(error?.error ?? `${r.status} al subir la carga`);
    }
    return { carga: (await r.json()) as Carga, inmuebles: null };
  }

  if (!/\.csv$/i.test(archivo.name)) throw new Error("Con los datos de ejemplo solo se leen archivos CSV. El servidor también aceptará XLSX.");
  const filas = leerCsv(await archivo.text());
  const limpieza = limpiarInmuebles(filas, zonas);
  const inmuebles = modo === "cambios" && limpieza.inmuebles.length ? fusionarCambios(vigentes, limpieza.inmuebles) : limpieza.inmuebles;
  const ids = new Set(inmuebles.map((i) => i.id_inmueble));
  const hallazgos = limpieza.columnasFaltantes.length
    ? [{ tipo: "fila_invalida" as const, cantidad: filas.length, ids: [], accion: `Faltan columnas obligatorias: ${limpieza.columnasFaltantes.join(", ")}. No se usó ninguna fila.` }]
    : limpieza.hallazgos;
  const carga: Carga = {
    id_carga: `carga-${String(numeroCarga).padStart(3, "0")}`,
    fecha: new Date().toISOString(),
    usuario,
    estado: limpieza.inmuebles.length ? "lista" : "con_errores",
    inmuebles: inmuebles.length,
    hogares: hogaresMock.filter((h) => ids.has(h.id_inmueble)).length,
    reporte: { archivo: archivo.name, filas_leidas: limpieza.filasLeidas, filas_validas: limpieza.inmuebles.length, hallazgos },
  };
  return { carga, inmuebles };
}

/** Solo mock: puntajes oficiales de una carga nueva (el servidor lo haría al procesarla). */
export function puntuarCargaMock(inmuebles: Inmueble[], datos: DatosApp): ResultadoInmueble[] {
  return calcularRiesgo({ inmuebles, hogares: hogaresMock, zonas: datos.zonas, eventos: datos.eventos }, PARAMETROS_POR_DEFECTO);
}
