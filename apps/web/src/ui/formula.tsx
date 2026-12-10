// Matemáticas con LaTeX para las respuestas del chat, con KaTeX (la misma notación de los libros: fracciones, subíndices,
// raíces, sumatorias). Se escribe como en markdown:
//   en línea:  $w_f$           en bloque:  $$R = 100 \times A \times (w_f V_f + w_s V_s) \times E$$
// KaTeX genera HTML propio desde el LaTeX (sin ejecutar scripts); `trust: false` bloquea \href, \url, etc.

import { useLayoutEffect, useMemo, useRef, type ReactNode, Fragment } from "react";
import katex from "katex";
import "katex/contrib/mhchem"; // química: \ce{6CO2 + 6H2O -> C6H12O6 + 6O2}
import "katex/dist/katex.min.css";
import "./formula.css";

function html(latex: string, bloque: boolean): string {
  return katex.renderToString(latex, { displayMode: bloque, throwOnError: false, trust: false, strict: "ignore", output: "html" });
}

/** Una expresión LaTeX. `bloque` la centra y la agranda (como $$ ... $$); si no cabe a lo ancho, se achica hasta caber. */
export function Latex({ texto, bloque = false }: { texto: string; bloque?: boolean }) {
  const h = useMemo(() => html(texto, bloque), [texto, bloque]);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!bloque || !el) return;
    const ajustar = () => {
      el.style.fontSize = "";
      // El ancho no baja exactamente en proporción a la letra: unas pocas pasadas hasta que quepa (mínimo la mitad).
      let escala = 1;
      for (let i = 0; i < 4 && el.scrollWidth > el.clientWidth && escala > 0.5; i++) {
        escala = Math.max(0.5, (escala * el.clientWidth) / el.scrollWidth - 0.01);
        el.style.fontSize = `${escala}em`;
      }
    };
    ajustar();
    // Se vuelve a medir si cambia el ancho disponible o la fórmula misma (al cargar las fuentes de KaTeX se ensancha).
    let vivo = true;
    void document.fonts.ready.then(() => vivo && ajustar());
    const ro = new ResizeObserver(() => ajustar());
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      vivo = false;
      ro.disconnect();
    };
  }, [h, bloque]);
  if (!bloque) return <span className="ui-latex" role="math" aria-label={texto} dangerouslySetInnerHTML={{ __html: h }} />;
  return <div ref={ref} className="ui-latex ui-latex--bloque" role="math" aria-label={texto} dangerouslySetInnerHTML={{ __html: h }} />;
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

/** Parte un texto en pedazos de texto plano y de matemáticas en línea ($...$ o \(...\)). Un $ suelto (precios) queda como texto. */
export function conMatematicas(texto: string, plano: (t: string, i: number) => ReactNode): ReactNode[] {
  return texto.split(/(\$[^$\n]+\$|\\\([^\n]+?\\\))/g).map((parte, i) => {
    if (parte.startsWith("\\(") && parte.endsWith("\\)")) return <Latex key={i} texto={parte.slice(2, -2)} />;
    if (parte.length > 2 && parte.startsWith("$") && parte.endsWith("$") && !/^\$\s|\s\$$/.test(parte)) {
      return <Latex key={i} texto={parte.slice(1, -1)} />;
    }
    return <Fragment key={i}>{plano(parte, i)}</Fragment>;
  });
}

/** ¿La línea es un bloque $$ ... $$ (o \[ ... \]) completo? Devuelve el LaTeX de adentro, o null. */
export function bloqueMatematico(linea: string): string | null {
  const m = /^\s*(?:\$\$(.+)\$\$|\\\[(.+)\\\])\s*$/.exec(linea);
  const v = m?.[1] ?? m?.[2];
  return v ? v.trim() : null;
}

/**
 * Deja cada bloque matemático en UNA línea ($$ ... $$), aunque venga en varias (entornos cases, aligned, matrices...) o
 * con \[ ... \]. Mientras un bloque se está escribiendo (sin cerrar) se oculta, para no mostrar LaTeX a medias.
 * Pásale el texto completo de la respuesta antes de recorrerlo línea por línea.
 */
export function prepararMatematicas(texto: string): string {
  const unir = (cuerpo: string) => `\n$$${cuerpo.replace(/\s*\n\s*/g, " ").trim()}$$\n`;
  let t = texto.replace(/\$\$([\s\S]+?)\$\$/g, (_, c: string) => unir(c)).replace(/\\\[([\s\S]+?)\\\]/g, (_, c: string) => unir(c));
  // Un "$$" o "\[" que quedó sin cerrar al final es un bloque a medio escribir.
  // Los bloques cerrados ya quedaron en pares de "$$": si sobra uno, el último es una apertura sin cierre. Cualquier
  // "\[" que siga ahí tampoco se cerró. (Buscar el último "$$" a secas cortaba la respuesta en el cierre de un bloque.)
  if ((t.match(/\$\$/g)?.length ?? 0) % 2) t = t.slice(0, t.lastIndexOf("$$"));
  const corchete = t.lastIndexOf("\\[");
  if (corchete >= 0) t = t.slice(0, corchete);
  return t;
}
