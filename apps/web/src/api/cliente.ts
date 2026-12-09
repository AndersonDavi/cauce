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
