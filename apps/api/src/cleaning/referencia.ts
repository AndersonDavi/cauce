// La limpieza es una sola para todo Cauce: la misma que usa el front en modo mock (apps/web/src/carga), que son
// funciones puras, sin navegador ni Node, con sus propios tests. Así el servidor y los datos de ejemplo dan el mismo
// reporte de calidad. Este archivo es el único punto de la API que conoce esa ruta: si la limpieza pasa a un paquete
// compartido (packages/), solo cambian estas dos líneas.

export { diferenciaCargas, leerCsv, limpiarInmuebles, normalizarColumna } from "../../../web/src/carga/limpieza.js";
export { CLAVE, fusionarPor, limpiarCostos, limpiarEventos, limpiarHogares, limpiarZonas } from "../../../web/src/carga/conjuntos.js";
