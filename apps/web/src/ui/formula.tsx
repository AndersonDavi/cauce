// Fórmula en bloque para las respuestas del chat: variables en cursiva con subíndice (wf → w_f, Vs → V_s), operadores con aire
// y fracciones con "/" en vertical. Sin librerías ni innerHTML. El texto fuente es el mismo que se escribe a mano:
//   R = 100 × A × (wf·Vf + ws·Vs) × E
// Una línea del chat que va entre $$ ... $$ se pinta con este componente.

import { Fragment, type ReactNode } from "react";
import "./formula.css";

const VARIABLE = /\b([A-Za-z])([fsr])\b|\b([A-Za-z])\b/g;

function Variables({ texto }: { texto: string }) {
  const partes: ReactNode[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(VARIABLE)) {
    const i = m.index ?? 0;
    if (i > ultimo) partes.push(<Fragment key={`t${i}`}>{texto.slice(ultimo, i)}</Fragment>);
    partes.push(
      <i key={`v${i}`} className="ui-formula__var">
        {m[1] ?? m[3]}
        {m[2] && <sub>{m[2]}</sub>}
      </i>,
    );
    ultimo = i + m[0].length;
  }
  if (ultimo < texto.length) partes.push(<Fragment key="fin">{texto.slice(ultimo)}</Fragment>);
  return <>{partes}</>;
}

/** Un lado con fracciones: "a / b" dentro de paréntesis o suelto se apila. */
function Lado({ texto }: { texto: string }) {
  const trozos = texto.split(/\s\/\s/);
  if (trozos.length === 2) {
    return (
      <span className="ui-formula__fraccion">
        <span>
          <Variables texto={trozos[0]!.trim()} />
        </span>
        <span>
          <Variables texto={trozos[1]!.trim()} />
        </span>
      </span>
    );
  }
  return <Variables texto={texto} />;
}

export function Formula({ texto, leyenda }: { texto: string; leyenda?: string }) {
  const [izq, der] = texto.split(/\s=\s/);
  return (
    <figure className="ui-formula">
      <div className="ui-formula__linea" role="math" aria-label={texto}>
        {der === undefined ? (
          <Lado texto={texto} />
        ) : (
          <>
            <Lado texto={izq!} />
            <span className="ui-formula__igual">=</span>
            <Lado texto={der} />
          </>
        )}
      </div>
      {leyenda && <figcaption>{leyenda}</figcaption>}
    </figure>
  );
}
