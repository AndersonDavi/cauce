// Tipos, constantes y validación de las fichas para la familia.

import { z } from "zod";

/** Cuerpo de POST /fichas. */
export const EsquemaCrearFicha = z.object({ id_inmueble: z.string().trim().min(1).max(40) });

/**
 * Los códigos salen al azar, sin relación con el id de la vivienda: quien tiene el código ve la dirección y el riesgo,
 * así que no se debe poder deducir. 10 caracteres de 36 posibles: unos 51 bits, imposible de adivinar probando.
 */
export const LARGO_CODIGO = 10;
export const ALFABETO_CODIGO = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Forma de un código al leerlo (ya normalizado). Lo que no cumple ni se busca. */
export const CODIGO_VALIDO = /^[a-z0-9]{6,32}$/;
