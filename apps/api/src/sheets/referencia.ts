// El contenido de la ficha para la familia es el mismo que arma el front en modo mock (apps/web/src/ficha): funciones
// puras, sin navegador ni red. Así la ficha del servidor y la del demo dicen lo mismo. Este archivo es el único punto
// de la API que conoce esa ruta.

export { construirFicha, eventosPorZona, medidaDelPlan, normalizarCodigo } from "../../../web/src/ficha/contenido.js";
