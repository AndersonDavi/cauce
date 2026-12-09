// La detección de alertas, las plantillas de los avisos y la elección de hogares son las mismas que usa el front en
// modo mock (apps/web/src/avisos): funciones puras, sin navegador ni red. Así el servidor y el demo dan las mismas
// alertas y los mismos textos. Este archivo es el único punto de la API que conoce esa ruta.

export { alertasDeLluvia, isoDeLectura } from "../../../web/src/avisos/alertas.js";
export { destinatariosHogares } from "../../../web/src/avisos/grupos.js";
export { asuntoCorreo, CANALES_HOGAR, mensajePara, type ContextoAviso } from "../../../web/src/avisos/plantillas.js";
