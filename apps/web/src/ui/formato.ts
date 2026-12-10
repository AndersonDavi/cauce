const entero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const numero = (n: number) => entero.format(n);
export const unDecimal = (n: number) => decimal.format(n);
// Espacio sin corte entre la cifra y el "%": así "54 %" no se parte al final de una línea.
export const porcentaje = (parte: number, total: number) => (total ? `${entero.format((100 * parte) / total)}\u00a0%` : "0\u00a0%");

/** Pesos colombianos: $10.000 M, $2,4 M y, por debajo de un millón, $350.000 (el formato vive en el motor). */
export { pesos as millones } from "@cauce/motor";

const fecha = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric" });

/** Fecha larga en español: 9 de diciembre de 2026. Devuelve el texto tal cual si no es una fecha. */
export const fechaLarga = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fecha.format(d);
};

const fechaConHora = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Fecha corta con hora: 9 dic 2026, 10:00 a. m. Devuelve el texto tal cual si no es una fecha. */
export const fechaHora = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fechaConHora.format(d);
};
