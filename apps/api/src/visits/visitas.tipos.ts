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
