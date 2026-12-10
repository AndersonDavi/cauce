// Visitas de campo: a qué inmueble ir primero y qué cambia lo que el funcionario observa.
//
// Una visita sirve más donde el puntaje es menos seguro: si el estado o el material de la vivienda se imputó (la moda de
// la zona), el riesgo puede estar subestimado o sobrestimado, y la visita lo resuelve. Por eso el orden es:
//   1. construcciones nuevas sin visita técnica (el reto las señala: 41 de 2026 en zona de amenaza);
//   2. inmuebles con el estado o el material sin dato (imputado);
//   3. riesgo crítico o alto que nunca se ha visitado;
//   4. el resto de crítico y alto.
// Dentro de cada grupo, por la posición en la priorización del plan.

import type { InmuebleMapa, NivelRiesgo, ParametrosModelo, ResultadoInmueble } from "@cauce/contrato";
import { nivelDe, puntajeDe, vulnerabilidadFisica } from "./riesgo.js";

export type MotivoVisita = "nueva_sin_visita" | "dato_faltante" | "nunca_visitado" | "riesgo";

export const ETIQUETA_MOTIVO: Record<MotivoVisita, string> = {
  nueva_sin_visita: "Construcción nueva sin visita técnica",
  dato_faltante: "Estado o material sin dato",
  nunca_visitado: "Nunca visitado",
  riesgo: "Riesgo alto o crítico",
};

const ORDEN: MotivoVisita[] = ["nueva_sin_visita", "dato_faltante", "nunca_visitado", "riesgo"];

const sinVisita = (inm: InmuebleMapa) => inm.fecha_ultima_visita === null || inm.marcas.includes("sin_visita_tecnica");

/** Por qué visitar este inmueble (el primer motivo es el que lo ordena), o null si no hace falta visitarlo. */
export function motivosDeVisita(inm: InmuebleMapa, nivel: NivelRiesgo): MotivoVisita[] | null {
  const m: MotivoVisita[] = [];
  if (inm.marcas.includes("construccion_nueva") && sinVisita(inm)) m.push("nueva_sin_visita");
  if (inm.marcas.includes("estado_imputado") || inm.marcas.includes("material_imputado") || !inm.estado_estructural) m.push("dato_faltante");
  const grave = nivel === "critico" || nivel === "alto";
  if (grave && sinVisita(inm)) m.push("nunca_visitado");
  if (grave) m.push("riesgo");
  return m.length ? m : null;
}

export interface PrioridadVisita {
  inm: InmuebleMapa;
  r: ResultadoInmueble;
  motivos: MotivoVisita[];
}

/** Los inmuebles que conviene visitar, en el orden en que conviene hacerlo. */
export function priorizarVisitas(inmuebles: Iterable<InmuebleMapa>, resultadoPorId: Map<string, ResultadoInmueble>): PrioridadVisita[] {
  const lista: PrioridadVisita[] = [];
  for (const inm of inmuebles) {
    const r = resultadoPorId.get(inm.id_inmueble);
    if (!r) continue;
    const motivos = motivosDeVisita(inm, r.nivel);
    if (motivos) lista.push({ inm, r, motivos });
  }
  return lista.sort((a, b) => ORDEN.indexOf(a.motivos[0]!) - ORDEN.indexOf(b.motivos[0]!) || a.r.posicion - b.r.posicion);
}

/**
 * El riesgo del inmueble con lo que vio el funcionario: el estado observado reemplaza al imputado y la vivienda deja
 * de contar como "sin visita técnica". Solo cambia la vulnerabilidad física; amenaza, social y exposición quedan.
 * Es una lectura para quien decide: el plan sigue saliendo de la carga vigente hasta que entren estos datos.
 */
export function riesgoConVisita(
  inm: InmuebleMapa,
  r: Pick<ResultadoInmueble, "A" | "Vs" | "E">,
  estado: InmuebleMapa["estado_estructural"],
  fecha: string,
  parametros: ParametrosModelo,
): { Vf: number; puntaje: number; nivel: NivelRiesgo } {
  const observado: InmuebleMapa = {
    ...inm,
    estado_estructural: estado ?? inm.estado_estructural,
    fecha_ultima_visita: fecha.slice(0, 10),
    marcas: inm.marcas.filter((m) => m !== "sin_visita_tecnica" && (estado ? m !== "estado_imputado" : true)),
  };
  const Vf = vulnerabilidadFisica(observado);
  const puntaje = puntajeDe(r.A, Vf, r.Vs, r.E, parametros.pesos);
  return { Vf, puntaje, nivel: nivelDe(puntaje, parametros.cortes) };
}
