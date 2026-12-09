// Tipos y límites del asistente: la petición, los mensajes que van al servidor de inferencia y las herramientas.

import { z } from "zod";
import type { CostoReferencia, EventoHistorico, ParametrosModelo } from "@cauce/contrato";
import type { Calculo } from "../model/modelo.tipos.js";

/** Turnos que se aceptan en una petición y cuántos de ellos se le pasan al modelo (los más recientes). */
export const MAXIMO_MENSAJES = 30;
export const MENSAJES_AL_MODELO = 12;
export const LARGO_MENSAJE_CHAT = 1_500;

/** Idas y vueltas con el modelo por pregunta: cada una puede traer consultas o la respuesta final. */
export const MAXIMO_RONDAS = 5;

/** Tokens de salida por ronda. Una respuesta del asistente es corta. */
export const TOKENS_POR_RONDA = 1_200;

/** Cuerpo de `POST /ia/chat` (`PeticionChat` del contrato). */
export const EsquemaChat = z.object({
  mensajes: z
    .array(z.object({ rol: z.enum(["usuario", "asistente"]), texto: z.string().trim().min(1).max(LARGO_MENSAJE_CHAT) }))
    .min(1)
    .max(MAXIMO_MENSAJES)
    .refine((mensajes) => mensajes.at(-1)?.rol === "usuario"),
});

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
}

/** Una consulta que el modelo puede pedir. Solo lee resultados del motor: no cambia nada. */
export interface Herramienta<A = unknown> {
  nombre: string;
  /** Cómo se le muestra al usuario en `consultas`. */
  titulo: string;
  descripcion: string;
  argumentos: z.ZodType<A>;
  /** Los mismos argumentos como JSON Schema, para el modelo. */
  esquema: Record<string, unknown>;
  ejecutar: (argumentos: A, contexto: ContextoChat) => unknown;
}
