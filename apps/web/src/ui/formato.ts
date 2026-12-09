const entero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const numero = (n: number) => entero.format(n);
export const unDecimal = (n: number) => decimal.format(n);
export const porcentaje = (parte: number, total: number) => (total ? `${entero.format((100 * parte) / total)} %` : "0 %");

/** Pesos colombianos en millones: $10.000 M. */
export const millones = (cop: number) => `$${entero.format(cop / 1_000_000)} M`;
