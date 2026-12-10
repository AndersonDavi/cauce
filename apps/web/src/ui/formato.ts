const entero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const numero = (n: number) => entero.format(n);
export const unDecimal = (n: number) => decimal.format(n);
// Espacio sin corte entre la cifra y el "%": así "54 %" no se parte al final de una línea.
export const porcentaje = (parte: number, total: number) => (total ? `${entero.format((100 * parte) / total)}\u00a0%` : "0\u00a0%");

/** Pesos colombianos: $10.000 M, $2,4 M y, por debajo de un millón, $350.000 (el formato vive en el motor). */
export { pesos as millones } from "@cauce/motor";

/**
 * Una cifra en pesos dicha como se lee en voz alta, para confirmar los ceros al escribirla: «cien mil pesos»,
 * «2,5 millones de pesos», «12 mil 500 millones de pesos». Si redondea, lo dice con «unos».
 */
export function pesosEnPalabras(cop: number): string {
  const n = Math.round(Math.max(0, cop));
  if (n === 0) return "cero pesos";
  if (n === 1) return "un peso";
  if (n < 10_000) return `${entero.format(n)} pesos`;
  let aproximado = false;
  // 1 → «un», 100 → «cien»; con un decimal por debajo de 10 y entero desde 10.
  const cifra = (x: number) => {
    const texto = x.toLocaleString("es-CO", { maximumFractionDigits: x < 10 ? 1 : 0 });
    if (Number(texto.replace(/\./g, "").replace(",", ".")) !== x) aproximado = true;
    return texto === "1" ? "un" : texto === "100" ? "cien" : texto;
  };
  let frase: string;
  if (n < 1_000_000) {
    const k = n / 1_000;
    frase = `${cifra(k)} mil pesos`;
  } else if (n < 1_000_000_000) {
    const m = n / 1_000_000;
    frase = m === 1 ? "un millón de pesos" : `${cifra(m)} millones de pesos`;
  } else if (n < 1_000_000_000_000) {
    // Como se dice en Colombia: «12 mil 500 millones», no «12.500 millones».
    const m = n / 1_000_000;
    const miles = Math.floor(m / 1_000);
    const resto = m - miles * 1_000;
    const restoRedondo = Math.round(resto);
    if (restoRedondo !== resto) aproximado = true;
    frase = `${miles === 1 ? "mil" : `${cifra(miles)} mil`}${restoRedondo ? ` ${cifra(restoRedondo)}` : ""} millones de pesos`;
  } else {
    const b = n / 1_000_000_000_000;
    frase = b === 1 ? "un billón de pesos" : `${cifra(b)} billones de pesos`;
  }
  return aproximado ? `unos ${frase}` : frase;
}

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
