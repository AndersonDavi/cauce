// Tipos y validación del módulo de planes.

import { z } from "zod";

/** Un factor de efecto: cuánto queda de A, Vf, Vs o E al aplicar una medida (0 = desaparece, 1 = no cambia). */
const Factor = z.number().min(0).max(1);

/**
 * Lo que llega para simular o guardar un plan (`ParametrosPlan` del contrato). Todo es opcional: lo que no venga se
 * completa con el presupuesto por defecto, los pesos guardados por planeación y los efectos por defecto del motor.
 */
export const EsquemaParametrosPlan = z.object({
  presupuesto_cop: z.number().finite().min(0).max(1e15).optional(),
  // Se revisa aparte con las mismas reglas que PUT /modelo/parametros.
  modelo: z.unknown().optional(),
  efectos: z
    .object({
      reubicar: z.object({ E: Factor }).optional(),
      mitigar_obra: z.object({ factorA: Factor }).optional(),
      mitigar_mejoramiento: z.object({ factorVf: Factor }).optional(),
      vigilar: z.object({ factorVf: Factor }).optional(),
      comunicar: z.object({ factorVs: Factor }).optional(),
    })
    .optional(),
});

/** Id con el que sale un plan simulado: no se guarda. */
export const ID_SIMULACION = "simulacion";
