// Tipos del módulo de datos.

import type { Hogar, Inmueble, ResultadoInmueble } from "@cauce/contrato";

/** Ficha de un inmueble para el funcionario. Los hogares son datos personales (Ley 1581): no salen en rutas públicas. */
export interface FichaInmueble {
  inmueble: Inmueble;
  resultado: ResultadoInmueble;
  hogares: Hogar[];
}
