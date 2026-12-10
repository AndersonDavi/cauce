// Ficha para la familia: POST /fichas crea el código de una vivienda y GET /fichas/:codigo (pública, sin cuenta) la lee.
// En mock el navegador hace de servidor: arma la ficha con los datos ya cargados (inmueble, resultado del motor y medida
// del plan) y el código sale del id del inmueble, así un enlace abierto más tarde en el mismo navegador resuelve.

import { PREFIJO_API, type EventoHistorico, type FichaFamilia, type InmuebleMapa, type PlanZona, type ResultadoInmueble } from "@cauce/contrato";
import { MODO } from "./cliente";
import { codigoDeInmueble, construirFicha, eventosPorZona, medidaDelPlan, normalizarCodigo } from "../ficha/contenido";

/** Lo que el navegador necesita para hacer de servidor en modo mock. En real no se usa. */
export interface ContextoFichaMock {
  inmuebles: InmuebleMapa[];
  resultadoPorId: Map<string, ResultadoInmueble>;
  eventos: Pick<EventoHistorico, "id_zona">[];
  planZonas: Pick<PlanZona, "inmuebles" | "medida" | "dentro_presupuesto">[];
  /** Fecha de los datos con que se calculó el riesgo (la de la carga). */
  actualizado: string;
}

async function pedir(url: string, init: RequestInit = {}): Promise<Response> {
  const token = localStorage.getItem("cauce.token");
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

async function errorDe(r: Response, accion: string): Promise<Error> {
  const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
  return new Error(cuerpo?.error ?? `${r.status} al ${accion}`);
}

/** En el navegador (modo mock, o con la API mientras no tenga /fichas): el código sale del id del inmueble. */
function crearLocal(id_inmueble: string, mock?: ContextoFichaMock): { codigo: string } {
  if (!mock?.inmuebles.some((i) => i.id_inmueble === id_inmueble)) throw new Error("No encontramos esa vivienda para crear su ficha.");
  return { codigo: codigoDeInmueble(id_inmueble) };
}

function leerLocal(codigo: string, mock: ContextoFichaMock): FichaFamilia | null {
  const buscado = normalizarCodigo(codigo);
  const inmueble = mock.inmuebles.find((i) => codigoDeInmueble(i.id_inmueble) === buscado);
  const resultado = inmueble && mock.resultadoPorId.get(inmueble.id_inmueble);
  if (!inmueble || !resultado) return null;
  return construirFicha(buscado, {
    inmueble,
    resultado,
    eventosZona: eventosPorZona(mock.eventos).get(inmueble.id_zona) ?? 0,
    medida: medidaDelPlan(mock.planZonas, inmueble.id_inmueble),
    actualizado: mock.actualizado,
  });
}

/**
 * Crea (o recupera) el código público de la ficha de una vivienda. Con la API, si todavía no tiene /fichas (404), la
 * ficha se arma en el navegador con los datos ya cargados: no lleva nada del hogar, así que no hace falta el servidor.
 */
export async function crearFicha(id_inmueble: string, mock?: ContextoFichaMock): Promise<{ codigo: string }> {
  if (MODO === "real") {
    const r = await pedir(`${PREFIJO_API}/fichas`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_inmueble }) });
    if (r.status === 404 && mock) return crearLocal(id_inmueble, mock);
    if (!r.ok) throw await errorDe(r, "crear la ficha");
    return (await r.json()) as { codigo: string };
  }
  return crearLocal(id_inmueble, mock);
}

/** Lee una ficha por su código. Devuelve null si el código no existe. */
export async function leerFicha(codigo: string, mock?: ContextoFichaMock): Promise<FichaFamilia | null> {
  if (MODO === "real") {
    const r = await pedir(`${PREFIJO_API}/fichas/${encodeURIComponent(codigo)}`);
    // 404: el código no existe o la API todavía no tiene la ruta; con los datos cargados, se intenta armarla aquí.
    if (r.status === 404) return mock ? leerLocal(codigo, mock) : null;
    if (!r.ok) throw await errorDe(r, "leer la ficha");
    return (await r.json()) as FichaFamilia;
  }
  if (!mock) throw new Error("Los datos todavía no están listos.");
  return leerLocal(codigo, mock);
}

/** Enlace público de una ficha: funciona en cualquier dispositivo sin cuenta. */
export const enlaceFicha = (codigo: string): string => `${location.origin}${location.pathname}#/ficha/${codigo}`;
