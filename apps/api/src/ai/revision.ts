// Revisión del texto que devuelve el modelo. Los números salen del motor: si el modelo escribe una cifra que no
// estaba en los datos, o se pasa del largo, el texto se descarta y sale la plantilla.

import type { Encargo } from "./ia.tipos.js";

const NUMERO = /\d+(?:[.,]\d+)*/g;

/** "1.220" → 1220, "38,5" → 38.5, "2024" → 2024. Lo que no se entiende queda como NaN y no coincide con nada. */
function aNumero(texto: string): number {
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto)) return Number(texto.replaceAll(".", "").replace(",", "."));
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(texto)) return Number(texto.replaceAll(",", ""));
  return Number(texto.replace(",", "."));
}

export const cifrasDe = (texto: string): number[] => (texto.match(NUMERO) ?? []).map(aNumero);

/** Quita el formato que a veces agrega el modelo (negritas, títulos, viñetas) y los espacios de sobra. */
function limpiar(crudo: string): string {
  return crudo
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*(#+|[-*•])\s+/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/**
 * Limpieza para el chat. El front pinta un markdown sencillo (docs/contrato.md): negrita, listas con `- ` o `1. `,
 * fórmulas en LaTeX y las gráficas `[[…]]`. Aquí se quita lo que no pinta: títulos, viñetas con asterisco y código.
 */
export function limpiarChat(crudo: string): string {
  return crudo
    .replace(/`/g, "")
    .replace(/^\s*#+\s+/gm, "")
    .replace(/^\s*[*•]\s+/gm, "- ")
    // Una gráfica va sola en su línea, sin negrita alrededor.
    .replace(/^[ \t*]*(\[\[[^\]\n]+\]\])[ \t*]*$/gm, "$1")
    // Cursiva con un solo asterisco: el chat no la pinta.
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Para comparar cifras: sin la numeración de las listas ("1. ") y con los valores de una gráfica separados. */
function sinFormato(texto: string): string {
  return texto.replace(/^\s*\d+[.)]\s/gm, "").replace(/\[\[[^\]]*\]\]/g, (grafica) => grafica.replaceAll(",", " "));
}

/** Cifras de `texto` que no aparecen en ninguna de las `fuentes`. */
export function cifrasAjenas(texto: string, fuentes: string[]): number[] {
  const permitidas = new Set(fuentes.flatMap((fuente) => cifrasDe(sinFormato(fuente))));
  return [...new Set(cifrasDe(sinFormato(texto)).filter((cifra) => !permitidas.has(cifra)))];
}

/** El texto listo para mostrar, o el motivo por el que no se puede usar (para el log: nunca incluye el texto). */
export function revisar(crudo: string, encargo: Encargo): { texto: string } | { rechazo: string } {
  const texto = limpiar(crudo);
  if (texto.length < 20) return { rechazo: "quedó vacío o demasiado corto" };
  if (texto.length > encargo.maximo) return { rechazo: `tiene ${texto.length} caracteres y el máximo es ${encargo.maximo}` };
  const permitidas = new Set(encargo.lineas.flatMap(cifrasDe));
  const ajena = cifrasDe(texto).find((cifra) => !permitidas.has(cifra));
  if (ajena !== undefined) return { rechazo: "trae una cifra que no estaba en los datos" };
  return { texto };
}
