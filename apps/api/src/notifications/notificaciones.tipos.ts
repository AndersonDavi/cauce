// Tipos, constantes y validación del módulo de notificaciones.

import { z } from "zod";
import type { CanalNotificacion, EstadoNotificacion } from "@cauce/contrato";

export const CANALES = ["telegram", "correo", "sms", "whatsapp", "llamada"] as const satisfies readonly CanalNotificacion[];

/**
 * Las alertas de lluvia se avisan solo por WhatsApp, el canal que prefiere más de la mitad de los hogares del sample.
 * Como no va SMS, el borrador usa el texto largo: dice qué estación midió cuánta lluvia y contra qué umbral.
 */
export const CANALES_ALERTA: CanalNotificacion[] = ["whatsapp"];

/** Un aviso cabe en un WhatsApp o un correo; un SMS largo se parte en varios. */
export const MAXIMO_MENSAJE = 1000;

/** Así se muestra el destino de un aviso a la zona: va a todos, sin lista de personas. */
export const DESTINO_ZONA = "Toda la zona";

/** Cuerpo de POST /notificaciones. Los hogares no se mandan: el servidor los elige (acepta_notificaciones y canal). */
export const EsquemaNuevaNotificacion = z.object({
  tipo: z.enum(["alerta_zona", "hogar"]),
  canal: z.enum(CANALES),
  id_zona: z.string().trim().min(1).max(40),
  mensaje: z.string().trim().min(1).max(MAXIMO_MENSAJE),
  fuente_texto: z.enum(["qvac", "plantilla"]).optional(),
  id_alerta: z.string().trim().min(1).max(80).nullable().optional(),
});

/** Cuerpo de POST /notificaciones/:id/aprobar: el texto corregido es opcional. */
export const EsquemaAprobacion = z.object({ mensaje: z.string().trim().min(1).max(MAXIMO_MENSAJE).optional() }).passthrough();

/** Cuerpo de POST /alertas/simular. */
export const EsquemaSimulacro = z.object({ id_zona: z.string().trim().min(1).max(40) }).passthrough();

/** Cuerpo de POST /notificaciones/:id/aclarar: el texto es opcional (si no viene, va el de la plantilla). */
export const EsquemaAclaracion = z.object({ mensaje: z.string().trim().min(1).max(MAXIMO_MENSAJE).optional() }).passthrough();

/** Resultado de intentar enviar una notificación aprobada. */
export type ResultadoEnvio = Extract<EstadoNotificacion, "enviada" | "simulada" | "fallida">;

/** Lo que el envío necesita saber además de la notificación. */
export interface DatosEnvio {
  asunto: string;
}
