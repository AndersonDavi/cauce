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

const CANTIDAD = String.raw`(?:\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|ning[uú]n|ninguna|varios|varias)`;
const PERSONAS = String.raw`(?:personas?|habitantes?|residentes?|ocupantes?|integrantes?|miembros?|menores|niñ[oa]s?|beb[eé]s?|infantes?|adult[oa]s?\s+mayor(?:es)?|ancian[oa]s?|abuel[oa]s?)`;
/** "8 personas", "dos menores de 5", "1 adulto mayor", "3 con discapacidad". */
const CONTEO_DE_PERSONAS = new RegExp(String.raw`(?<![\w.,-])${CANTIDAD}\s+(?:${PERSONAS}|(?:personas?\s+)?con\s+discapacidad)`, "i");
/** Categorías del hogar: grupo de SISBÉN, tenencia o estrato con su valor. */
const CATEGORIA_DEL_HOGAR = /SISB[ÉE]N\s*:?\s*(?:es\s+|grupo\s+)?(?:[A-D]\b|sin encuesta)|tenencia\s*:\s*\S|\b(?:en arriendo|arrendad[oa]|posesi[oó]n sin t[ií]tulo|familiar\/cedida|vivienda propia)\b|estrato\s*:?\s*\d/i;
const INMUEBLE = /INM-\d+/i;

/**
 * Si un texto da datos de las personas de un inmueble (cuántas viven allí, quiénes son o cómo es el hogar).
 * - `soloInmuebles`: en la respuesta solo hay consultas de inmuebles concretos, así que cualquier conteo de personas
 *   o categoría del hogar es de un inmueble (y, como esos datos no viajan al modelo, inventado).
 * - Si además hubo consultas agregadas (zona, plan), un conteo de personas puede ser legítimo: solo cuenta como
 *   revelación el que va en la misma línea que el identificador de un inmueble.
 */
export function revelaPersonas(texto: string, soloInmuebles: boolean): boolean {
  const delata = (parte: string) => CONTEO_DE_PERSONAS.test(parte) || CATEGORIA_DEL_HOGAR.test(parte);
  if (soloInmuebles) return delata(texto);
  return texto.split("\n").some((linea) => INMUEBLE.test(linea) && delata(linea));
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
