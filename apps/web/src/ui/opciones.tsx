// Menú de opciones: un botón que abre una lista de casillas (prender o apagar cosas) y, debajo, atajos. Se cierra con
// Escape o al tocar fuera. Lo usa el mapa para elegir qué capas se ven.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Boton } from "./componentes";

export interface OpcionCasilla {
  id: string;
  etiqueta: ReactNode;
  activa: boolean;
}

export function MenuOpciones({ etiqueta, icono, titulo, opciones, onCambio, atajos = [], marcado }: {
  /** Texto del botón. */
  etiqueta: ReactNode;
  icono?: ReactNode;
  /** Título dentro del menú. */
  titulo?: string;
  opciones: OpcionCasilla[];
  onCambio: (id: string, activa: boolean) => void;
  atajos?: { etiqueta: string; onClick: () => void }[];
  /** El botón se ve presionado (por ejemplo, cuando algo está oculto). */
  marcado?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", cerrar);
    document.addEventListener("pointerdown", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("pointerdown", cerrar);
    };
  }, [abierto]);

  return (
    <div className="ui-opciones" ref={raiz}>
      <Boton variante={marcado ? "primario" : "secundario"} tamano="s" aria-haspopup="true" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {icono}
        {etiqueta}
      </Boton>
      {abierto && (
        <div className="ui-opciones__menu" role="group" aria-label={titulo}>
          {titulo && <p className="ui-opciones__titulo">{titulo}</p>}
          {opciones.map((o) => (
            <label key={o.id} className="ui-opciones__casilla">
              <input type="checkbox" checked={o.activa} onChange={(e) => onCambio(o.id, e.target.checked)} />
              <span>{o.etiqueta}</span>
            </label>
          ))}
          {atajos.length > 0 && (
            <div className="ui-opciones__atajos">
              {atajos.map((a) => (
                <button
                  key={a.etiqueta}
                  type="button"
                  className="ui-opciones__atajo"
                  onClick={() => {
                    a.onClick();
                  }}
                >
                  {a.etiqueta}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
