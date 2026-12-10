// Tipos del módulo de datos.

import type { InmuebleMapa, ResultadoInmueble } from "@cauce/contrato";

/**
 * Ficha de un inmueble para el funcionario. No lleva hogares ni conteos de personas: esos datos (Ley 1581) se quedan en
 * la API, que los usa para calcular, y solo salen como totales agregados.
 */
export interface FichaInmueble {
  inmueble: InmuebleMapa;
  resultado: ResultadoInmueble;
}
