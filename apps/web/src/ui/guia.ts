// Guía de uso con driver.js: un recorrido corto por pantalla que señala cada parte y dice para qué sirve. Sale sola la
// primera vez que alguien entra a esa pantalla; si la termina o marca "No volver a mostrar", no vuelve a salir sola
// (queda guardado por usuario en este navegador). "Ver la guía" del menú del usuario la repite cuando se quiera.

import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";

export interface PasoGuia {
  /** Selector del elemento a señalar; sin él, el paso sale centrado. */
  elemento?: string;
  titulo: string;
  texto: string;
}

const llave = (usuario: string, pantalla: string) => `cauce.guia.${usuario || "prueba"}.${pantalla}`;
export const guiaVista = (usuario: string, pantalla: string) => localStorage.getItem(llave(usuario, pantalla)) === "vista";
const marcarVista = (usuario: string, pantalla: string) => localStorage.setItem(llave(usuario, pantalla), "vista");

/** Muestra la guía de una pantalla. Sin `forzar`, solo si esa persona no la terminó ni pidió no volver a verla. */
export function mostrarGuia(pantalla: string, pasos: PasoGuia[], usuario: string, forzar = false): void {
  if (!pasos.length || (!forzar && guiaVista(usuario, pantalla))) return;
  // Los pasos cuyo elemento no está en pantalla (por ejemplo, un panel plegado) se saltan.
  const visibles = pasos.filter((p) => {
    if (!p.elemento) return true;
    const el = document.querySelector(p.elemento);
    if (!el) return false;
    // Un panel plegado sigue en la página pero sin ancho: señalarlo mostraría una barrita vacía.
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 20 && getComputedStyle(el).visibility !== "hidden";
  });
  if (!visibles.length) return;
  let noMostrar = false;
  let terminada = false;
  const steps: DriveStep[] = visibles.map((p) => ({ element: p.elemento, popover: { title: p.titulo, description: p.texto } }));
  const d = driver({
    steps,
    showProgress: true,
    progressText: "{{current}} de {{total}}",
    nextBtnText: "Siguiente",
    prevBtnText: "Atrás",
    doneBtnText: "Listo",
    popoverClass: "ui-guia",
    stagePadding: 6,
    stageRadius: 14,
    onPopoverRender: (popover) => {
      // Casilla "No volver a mostrar" en el pie de cada paso.
      const etiqueta = document.createElement("label");
      etiqueta.className = "ui-guia__no-mostrar";
      const casilla = document.createElement("input");
      casilla.type = "checkbox";
      casilla.checked = noMostrar;
      casilla.addEventListener("change", () => {
        noMostrar = casilla.checked;
      });
      etiqueta.append(casilla, document.createTextNode("No volver a mostrar"));
      popover.footer.prepend(etiqueta);
    },
    onNextClick: () => {
      if (d.isLastStep()) terminada = true;
      d.moveNext();
    },
    onDestroyed: () => {
      if (terminada || noMostrar) marcarVista(usuario, pantalla);
    },
  });
  d.drive();
}

/** Pide repetir la guía de la pantalla actual (lo escucha la app). */
export const repetirGuia = () => window.dispatchEvent(new CustomEvent("cauce:guia"));
