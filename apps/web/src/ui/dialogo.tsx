// Ventana modal: se abre sobre la app, atrapa el foco, se cierra con Esc o tocando fuera y devuelve el foco a quien la
// abrió. En el celular ocupa toda la pantalla. Con `imprimible`, al imprimir solo sale su contenido.

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Boton } from "./componentes";

const ENFOCABLES = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function Dialogo({ abierto, onCerrar, titulo, children, imprimible, ancho = 960 }: { abierto: boolean; onCerrar: () => void; titulo: string; children: ReactNode; imprimible?: boolean; ancho?: number }) {
  const idTitulo = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  cerrarRef.current = onCerrar;

  useEffect(() => {
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = desborde;
      previo?.focus?.({ preventScroll: true });
    };
  }, [abierto]);

  if (!abierto) return null;

  const teclas = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      return cerrarRef.current();
    }
    if (e.key !== "Tab") return;
    // El foco no sale de la ventana: de la última acción vuelve a la primera y al revés.
    const lista = [...(panelRef.current?.querySelectorAll<HTMLElement>(ENFOCABLES) ?? [])].filter((el) => el.offsetParent !== null);
    if (!lista.length) return e.preventDefault();
    const primero = lista[0]!;
    const ultimo = lista[lista.length - 1]!;
    if (e.shiftKey && (document.activeElement === primero || document.activeElement === panelRef.current)) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    }
  };

  return createPortal(
    <div
      className={imprimible ? "ui-dialogo ui-dialogo--imprimible" : "ui-dialogo"}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div ref={panelRef} className="ui-dialogo__panel" style={{ maxWidth: ancho }} role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1} onKeyDown={teclas}>
        <header className="ui-dialogo__cabecera">
          <h2 id={idTitulo} className="ui-dialogo__titulo">
            {titulo}
          </h2>
          <Boton variante="fantasma" tamano="s" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </Boton>
        </header>
        <div className="ui-dialogo__cuerpo">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
