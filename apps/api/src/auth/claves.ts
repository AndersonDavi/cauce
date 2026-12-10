// Huellas de claves y códigos. Nunca se guarda una clave ni un código en claro: solo su huella con scrypt y una sal
// aleatoria propia, así dos cuentas con la misma clave no tienen la misma huella.

import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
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

/** Token de un enlace de invitación: 32 bytes al azar, en letras que caben en una URL (43 caracteres). */
export const tokenAlAzar = (): string => randomBytes(32).toString("base64url");

/**
 * Huella de un token. Con 256 bits al azar no hace falta scrypt ni sal: no hay cómo adivinarlo probando, y una huella
 * fija permite encontrar la invitación sin guardar el token.
 */
export const huellaDeToken = (token: string): string => createHash("sha256").update(token).digest("hex");

// ---------- Verificación en dos pasos (TOTP, RFC 6238) ----------
// Lo que esperan las apps de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…): SHA-1, códigos de
// 6 dígitos que cambian cada 30 segundos y un secreto en base32.

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIODO_S = 30;

/** Secreto nuevo para una app de autenticación: 20 bytes al azar, en base32 (32 letras). */
export function secretoTotp(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let valor = 0;
  let salida = "";
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      salida += BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += BASE32[(valor << (5 - bits)) & 31];
  return salida;
}

function desdeBase32(texto: string): Buffer {
  const bytes: number[] = [];
  let bits = 0;
  let valor = 0;
  for (const c of texto.replace(/=+$/, "").toUpperCase()) {
    const i = BASE32.indexOf(c);
    if (i < 0) continue;
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Paso de 30 segundos de un momento (ms): el contador del código. */
export const pasoDe = (momento: number): number => Math.floor(momento / 1000 / PERIODO_S);

/** Código de 6 dígitos de un secreto para un paso. */
export function codigoTotp(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac("sha1", desdeBase32(secreto)).update(contador).digest();
  const corte = hmac[hmac.length - 1]! & 15;
  const numero = (hmac.readUInt32BE(corte) & 0x7fffffff) % 1_000_000;
  return String(numero).padStart(6, "0");
}

/**
 * El paso en que vale el código, o null. Acepta el paso actual y uno antes o después (±30 s) por si el reloj del celular
 * va un poco corrido. Compara en tiempo constante.
 */
export function pasoDelCodigo(secreto: string, codigo: string, momento = Date.now()): number | null {
  const actual = pasoDe(momento);
  let encontrado: number | null = null;
  for (const paso of [actual - 1, actual, actual + 1]) {
    const esperado = Buffer.from(codigoTotp(secreto, paso));
    const dado = Buffer.from(codigo.padEnd(6).slice(0, 6));
    if (timingSafeEqual(esperado, dado)) encontrado = paso;
  }
  return encontrado;
}

/** Enlace para el QR que leen las apps de autenticación. */
export const enlaceTotp = (correo: string, secreto: string): string =>
  `otpauth://totp/${encodeURIComponent(`Cauce:${correo}`)}?secret=${secreto}&issuer=Cauce&algorithm=SHA1&digits=6&period=${PERIODO_S}`;
