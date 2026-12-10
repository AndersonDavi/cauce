// Tipos y límites del asistente: la petición, los mensajes que van al servidor de inferencia y las herramientas.

import { z } from "zod";
import type { Carga, CostoReferencia, EventoHistorico, ParametrosModelo, RespuestaAsistente, Usuario, VisitaProgramada } from "@cauce/contrato";
import type { Calculo } from "../model/modelo.tipos.js";

/** Largo de la pregunta y de cada mensaje del historial (las respuestas del asistente son más largas). */
export const LARGO_PREGUNTA = 1_500;
export const LARGO_EN_HISTORIAL = 8_000;
/** Mensajes del historial que se aceptan y cuántos de ellos se le pasan al modelo (los más recientes). */
export const MAXIMO_HISTORIAL = 60;
export const HISTORIAL_AL_MODELO = 10;
/** Lo que se le pasa al modelo de cada mensaje anterior. */
export const LARGO_AL_MODELO = 2_000;

/** Idas y vueltas con el modelo por pregunta: cada una puede traer consultas o la respuesta final. */
export const MAXIMO_RONDAS = 5;

/** Tokens de salida por ronda. Una respuesta del asistente es corta. */
export const TOKENS_POR_RONDA = 1_200;

/** Atajos que se ofrecen con una respuesta. */
export const MAXIMO_ACCIONES = 2;

/** Cuerpo de `POST /ia/preguntar` (ruta `preguntar` del contrato). */
export const EsquemaPregunta = z.object({
  pregunta: z.string().trim().min(1).max(LARGO_PREGUNTA),
  historial: z
    .array(z.object({ de: z.enum(["usuario", "asistente"]), texto: z.string().max(LARGO_EN_HISTORIAL) }))
    .max(MAXIMO_HISTORIAL)
    .default([]),
  /** Pantalla de la app desde la que se pregunta. */
  vista: z.string().trim().max(40).optional(),
});

export type Accion = RespuestaAsistente["acciones"][number];
export type HerramientaUsada = RespuestaAsistente["herramientas"][number];

/** Una consulta que pide el modelo. `argumentos` llega como texto JSON. */
export interface LlamadaQvac {
  id: string;
  nombre: string;
  argumentos: string;
}

/** Mensajes con la forma de la API compatible con OpenAI. */
export type MensajeQvac =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** Lo que devuelve el modelo en una ronda: texto, consultas o las dos cosas. */
export interface TurnoQvac {
  texto: string | null;
  llamadas: LlamadaQvac[];
}

/** Datos sobre los que consultan las herramientas: se leen una vez por pregunta. */
export interface ContextoChat {
  calculo: Calculo;
  eventos: EventoHistorico[];
  costos: CostoReferencia[];
  parametros: ParametrosModelo;
  /** La carga vigente de cada conjunto de datos. */
  cargas: Carga[];
  /** Quién pregunta: el funcionario de campo consulta su agenda; planeación, la de todos. */
  usuario: Usuario | null;
  /** Agenda de visitas (ya dice cuáles se hicieron). */
  agenda: VisitaProgramada[];
}

/** Lo que devuelve una consulta cuando no puede responder: vuelve al modelo como dato para que corrija. */
export interface Fallo {
  error: string;
  [dato: string]: unknown;
}

/** Una consulta que el modelo puede pedir. Solo lee resultados del motor: no cambia nada. */
export interface Herramienta<A = unknown, R = unknown> {
  nombre: string;
  descripcion: string;
  argumentos: z.ZodType<A>;
  /** Los mismos argumentos como JSON Schema, para el modelo. */
  esquema: Record<string, unknown>;
  ejecutar: (argumentos: A, contexto: ContextoChat) => R | Fallo;
  /** Qué se consultó, en pocas palabras, para mostrarlo junto a la respuesta. */
  resumir: (resultado: R) => string;
  /** Atajo de la app que tiene sentido ofrecer después de esta consulta. */
  accion?: Accion;
  /** true si devuelve inmuebles uno por uno: una respuesta sobre ellos no puede traer datos de las personas que los habitan. */
  porInmueble?: boolean;
}
