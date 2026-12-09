// Tipos y constantes de la lluvia: los archivos del sample y los filtros de las lecturas.

import { z } from "zod";
import type { EstacionLluvia, LecturaLluvia } from "@cauce/contrato";

export const ARCHIVO_ESTACIONES = "estaciones_lluvia.csv";
export const ARCHIVO_LLUVIA = "lluvia_horaria_sep2026.csv";

const momento = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/)
  .optional();

/** Filtros de `GET /lluvia` (ruta `lluvia` del contrato). Un filtro vacío cuenta como no enviado. */
export const EsquemaLluvia = z.preprocess(
  (query) => Object.fromEntries(Object.entries((query ?? {}) as Record<string, unknown>).filter(([, valor]) => valor !== "")),
  z.object({ id_estacion: z.string().trim().min(1).max(40).optional(), desde: momento, hasta: momento }),
);

export interface DatosLluvia {
  estaciones: EstacionLluvia[];
  lecturas: LecturaLluvia[];
}
