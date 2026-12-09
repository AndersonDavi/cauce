const entero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const numero = (n: number) => entero.format(n);
export const unDecimal = (n: number) => decimal.format(n);
export const porcentaje = (parte: number, total: number) => (total ? `${entero.format((100 * parte) / total)} %` : "0 %");

/** Pesos colombianos en millones: $10.000 M. */
export const millones = (cop: number) => `$${entero.format(cop / 1_000_000)} M`;

const fecha = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric" });

/** Fecha larga en español: 9 de diciembre de 2026. Devuelve el texto tal cual si no es una fecha. */
export const fechaLarga = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fecha.format(d);
};
