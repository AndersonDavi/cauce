// Matemáticas con LaTeX para las respuestas del chat, con KaTeX (la misma notación de los libros: fracciones, subíndices,
// raíces, sumatorias). Se escribe como en markdown:
//   en línea:  $w_f$           en bloque:  $$R = 100 \times A \times (w_f V_f + w_s V_s) \times E$$
// KaTeX genera HTML propio desde el LaTeX (sin ejecutar scripts); `trust: false` bloquea \href, \url, etc.

import { useMemo, type ReactNode, Fragment } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import "./formula.css";

function html(latex: string, bloque: boolean): string {
  return katex.renderToString(latex, { displayMode: bloque, throwOnError: false, trust: false, strict: "ignore", output: "html" });
}

/** Una expresión LaTeX. `bloque` la centra y la agranda (como $$ ... $$). */
export function Latex({ texto, bloque = false }: { texto: string; bloque?: boolean }) {
  const h = useMemo(() => html(texto, bloque), [texto, bloque]);
  const Etiqueta = bloque ? "div" : "span";
  return <Etiqueta className={bloque ? "ui-latex ui-latex--bloque" : "ui-latex"} role="math" aria-label={texto} dangerouslySetInnerHTML={{ __html: h }} />;
}

/** Fórmula destacada, con una leyenda opcional debajo. */
export function Formula({ texto, leyenda }: { texto: string; leyenda?: string }) {
  return (
    <figure className="ui-formula">
      <Latex texto={texto} bloque />
      {leyenda && <figcaption>{leyenda}</figcaption>}
    </figure>
  );
}

/** Parte un texto en pedazos de texto plano y de matemáticas en línea ($...$). Un $ suelto (precios) queda como texto. */
export function conMatematicas(texto: string, plano: (t: string, i: number) => ReactNode): ReactNode[] {
  return texto.split(/(\$[^$\n]+\$)/g).map((parte, i) => {
    if (parte.length > 2 && parte.startsWith("$") && parte.endsWith("$") && !/^\$\s|\s\$$/.test(parte)) {
      return <Latex key={i} texto={parte.slice(1, -1)} />;
    }
    return <Fragment key={i}>{plano(parte, i)}</Fragment>;
  });
}

/** ¿La línea es un bloque $$ ... $$ completo? Devuelve el LaTeX de adentro, o null. */
export function bloqueMatematico(linea: string): string | null {
  const m = /^\s*\$\$(.+)\$\$\s*$/.exec(linea);
  return m ? m[1]!.trim() : null;
}
