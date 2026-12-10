// Ventana modal: se abre sobre la app, atrapa el foco, se cierra con Esc o tocando fuera y devuelve el foco a quien la
// abrió. En el celular ocupa toda la pantalla. Con `imprimible`, al imprimir solo sale su contenido.

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Boton, BotonCerrar } from "./componentes";

const ENFOCABLES = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * `portada`: sin barra de título (el título queda para lectores de pantalla y la X flota arriba a la derecha) y el
 * contenido centrado en la altura: para una bienvenida que es casi una pantalla propia.
 */
export function Dialogo({ abierto, onCerrar, titulo, children, imprimible, ancho = 960, portada }: { abierto: boolean; onCerrar: () => void; titulo: string; children: ReactNode; imprimible?: boolean; ancho?: number; portada?: boolean }) {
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
      <div ref={panelRef} className={portada ? "ui-dialogo__panel ui-dialogo__panel--portada" : "ui-dialogo__panel"} style={{ maxWidth: ancho }} role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1} onKeyDown={teclas}>
        <header className="ui-dialogo__cabecera">
          <h2 id={idTitulo} className={portada ? "ui-solo-lector" : "ui-dialogo__titulo"}>
            {titulo}
          </h2>
          <BotonCerrar onClick={onCerrar} />
        </header>
        <div className="ui-dialogo__cuerpo">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Confirmación en una ventana modal, para acciones que no se deshacen solas (quitar un acceso, borrar…): la pregunta, el
 * botón de confirmar y "Cancelar". Esc, tocar fuera o la X cancelan; el foco empieza en "Cancelar", lo seguro.
 */
export function DialogoConfirmar({ abierto, titulo, children, confirmar, cancelar = "Cancelar", ocupado, deshabilitado, peligro, onConfirmar, onCerrar }: {
  abierto: boolean;
  /** Acción destructiva: el botón de confirmar va en rojo. */
  peligro?: boolean;
  /** El botón de confirmar no responde (falta elegir algo, o no hay cambio). */
  deshabilitado?: boolean;
  titulo: string;
  children: ReactNode;
  confirmar: string;
  cancelar?: string;
  ocupado?: boolean;
  onConfirmar: () => void;
  onCerrar: () => void;
}) {
  const cancelarRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (abierto) requestAnimationFrame(() => cancelarRef.current?.focus());
  }, [abierto]);
  return (
    <Dialogo abierto={abierto} onCerrar={ocupado ? () => {} : onCerrar} titulo={titulo} ancho={460}>
      <div className="ui-confirmacion">
        <div className="ui-confirmacion__texto">{children}</div>
        <div className="ui-confirmacion__botones">
          <Boton ref={cancelarRef} variante="fantasma" disabled={ocupado} onClick={onCerrar}>
            {cancelar}
          </Boton>
          <Boton variante={peligro ? "peligro" : "primario"} disabled={ocupado || deshabilitado} onClick={onConfirmar}>
            {ocupado ? "Un momento…" : confirmar}
          </Boton>
        </div>
      </div>
    </Dialogo>
  );
}
