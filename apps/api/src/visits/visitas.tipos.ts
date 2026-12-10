// Tipos, constantes y validación de las visitas de campo.

import { z } from "zod";

export const MAXIMO_OBSERVACIONES = 2000;

/**
 * Cuerpo de POST /visitas. El funcionario no se toma del cuerpo: es quien tiene la sesión, para que nadie registre
 * una visita a nombre de otro.
 */
export const EsquemaVisita = z.object({
  id_inmueble: z.string().trim().min(1).max(40),
  estado_estructural: z.enum(["Bueno", "Regular", "Malo"]).nullable().default(null),
  observaciones: z.string().trim().max(MAXIMO_OBSERVACIONES).default(""),
});

/** Filtro de GET /visitas. Un filtro vacío cuenta como no enviado. */
export const EsquemaFiltroVisitas = z.object({ funcionario: z.string().trim().max(100).optional() });

/** Cuerpo de POST /visitas/agenda. */
export const EsquemaProgramar = z.object({
  id_inmueble: z.string().trim().min(1).max(40),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  funcionario: z.string().trim().min(1).max(100).optional(),
});

/** Hasta cuántos días adelante se programa. */
export const DIAS_AGENDA = 60;

/** Hoy en Colombia, AAAA-MM-DD (la agenda es por días de allá, no del servidor). */
export const hoyColombia = (ahora = new Date()) => new Date(ahora.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
