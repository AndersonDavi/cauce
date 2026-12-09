// Insignias de amenaza: círculo en el color de la amenaza con su glifo en blanco.
// El mismo dibujo sirve para la interfaz (React) y para el mapa (imagen rasterizada para MapLibre).

import type { TipoAmenaza } from "@cauce/contrato";
import { COLOR_AMENAZA, ETIQUETA_AMENAZA } from "./colores";

/** Glifos en un lienzo de 24×24, centrados en un círculo de radio 11. */
const GLIFO: Record<TipoAmenaza, string> = {
  // Gota con una ola debajo.
  inundacion: '<path d="M12 4.6c2.4 2.9 3.9 5 3.9 6.9a3.9 3.9 0 0 1-7.8 0c0-1.9 1.5-4 3.9-6.9Z" fill="#fff"/><path d="M6 17.6c1-.8 2-.8 3 0s2 .8 3 0 2-.8 3 0 2 .8 3 0" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>',
  // Ladera con rocas que caen.
  deslizamiento: '<path d="M5 18h14L10.5 8.2Z" fill="#fff"/><circle cx="15.6" cy="8.6" r="1.6" fill="#fff"/><circle cx="18" cy="11.8" r="1.15" fill="#fff"/>',
  // Llama.
  incendio_forestal: '<path d="M12.3 4.4c.3 2.4 3.9 4.2 3.9 8.2a4.2 4.2 0 0 1-8.4 0c0-1.9.9-3.2 2.1-4.3.1 1.4.8 2.3 1.8 2.6-.4-2.6.2-4.5.6-6.5Z" fill="#fff"/>',
};

function svg(tipo: TipoAmenaza, borde: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${COLOR_AMENAZA[tipo]}" stroke="${borde}" stroke-width="1.4"/>${GLIFO[tipo]}</svg>`;
}

export function IconoAmenaza({ tipo, tamano = 18, titulo }: { tipo: TipoAmenaza; tamano?: number; titulo?: boolean }) {
  return (
    <span
      className="ui-amenaza"
      role={titulo ? "img" : undefined}
      aria-label={titulo ? ETIQUETA_AMENAZA[tipo] : undefined}
      aria-hidden={titulo ? undefined : true}
      style={{ width: tamano, height: tamano }}
      // El SVG es una constante propia, no viene de datos externos.
      dangerouslySetInnerHTML={{ __html: svg(tipo, "rgba(255,255,255,0.85)") }}
    />
  );
}

/** Imágenes para MapLibre (2× para pantallas densas). */
export function imagenesAmenaza(px = 44): Promise<{ nombre: string; imagen: HTMLImageElement }[]> {
  const tipos = Object.keys(GLIFO) as TipoAmenaza[];
  return Promise.all(
    tipos.map(
      (tipo) =>
        new Promise<{ nombre: string; imagen: HTMLImageElement }>((resolver, fallar) => {
          const img = new Image(px, px);
          img.onload = () => resolver({ nombre: `amenaza-${tipo}`, imagen: img });
          img.onerror = fallar;
          img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg(tipo, "#ffffff").replace("<svg ", `<svg width="${px}" height="${px}" `))}`;
        }),
    ),
  );
}
