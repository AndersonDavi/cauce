// Huellas de claves y códigos. Nunca se guarda una clave ni un código en claro: solo su huella con scrypt y una sal
// aleatoria propia, así dos cuentas con la misma clave no tienen la misma huella.

import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import type { Huella } from "./sesion.tipos.js";

const LARGO_HUELLA = 32;
const LARGO_SAL = 16;

export function huellaDe(secreto: string): Huella {
  const sal = randomBytes(LARGO_SAL);
  return { sal, valor: scryptSync(secreto, sal, LARGO_HUELLA) };
}

/** Compara en tiempo constante: tarda lo mismo acierte o no. */
export function coincide(secreto: string, huella: Huella): boolean {
  return timingSafeEqual(scryptSync(secreto, huella.sal, LARGO_HUELLA), huella.valor);
}

/** Código de 6 dígitos al azar, con ceros a la izquierda ("004217"). */
export const codigoAlAzar = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");
