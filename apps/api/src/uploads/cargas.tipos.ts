// Tipos y constantes del módulo de cargas.

import type { ConjuntoDatos, Hallazgo } from "@cauce/contrato";
import type { DatosVersion } from "../database/almacen.js";

export const CONJUNTOS = ["inmuebles", "hogares", "zonas", "eventos", "costos"] as const satisfies readonly ConjuntoDatos[];

/**
 * Cómo se toma un archivo:
 * - "completo": es el conjunto entero; lo que no venga queda retirado.
 * - "cambios": solo registros nuevos o corregidos; se mezclan con la versión vigente y no se retira ninguno.
 */
export const MODOS = ["completo", "cambios"] as const;
export type ModoCarga = (typeof MODOS)[number];

/** Lo que entrega multer del archivo subido. */
export interface ArchivoMultipart {
  originalname: string;
  buffer: Buffer;
}

/** Resultado de limpiar un archivo: los datos de la versión y lo que va al reporte de calidad. */
export interface Limpia {
  version: DatosVersion;
  hallazgos: Hallazgo[];
  filasLeidas: number;
  validos: number;
  columnasFaltantes: string[];
}
