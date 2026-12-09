// Segunda barrera del servidor sobre lo que entrega la limpieza compartida. La limpieza corrige y reporta; esto
// garantiza dos cosas que el servidor no puede dejar pasar aunque la limpieza cambie: que ningún teléfono completo
// quede guardado (Ley 1581) y que ninguna geometría mal formada llegue a ser la versión vigente de las zonas.

import type { Hallazgo, Hogar, ZonasGeoJSON } from "@cauce/contrato";
import type { HogaresSeguros, TelefonoSeguro, ZonasSeguras } from "./resguardo.tipos.js";

/** Forma aceptada de un teléfono enmascarado: hasta 3 dígitos, asteriscos y hasta 4 dígitos (300***1234). */
const ENMASCARADO = /^\d{0,3}\*{3,}\d{0,4}$/;

/**
 * Deja un teléfono en forma enmascarada. Lo que ya viene bien enmascarado no se toca. Cualquier otro valor con 7 o
 * más dígitos (un celular, un fijo, o un número con un asterisco suelto) se enmascara ocultando al menos 3 dígitos.
 */
export function telefonoSeguro(valor: string): TelefonoSeguro {
  const texto = valor.trim();
  if (texto === "" || ENMASCARADO.test(texto)) return { valor: texto, cambio: false };
  const digitos = texto.replace(/\D/g, "");
  if (digitos.length < 7) return { valor: texto, cambio: false }; // no es un teléfono completo
  const inicio = digitos.length >= 10 ? digitos.slice(0, 3) : "";
  return { valor: `${inicio}***${digitos.slice(-4)}`, cambio: true };
}

/** Suma ids a un hallazgo del mismo tipo o lo crea, sin repetir ids. */
function anotar(hallazgos: Hallazgo[], tipo: Hallazgo["tipo"], ids: string[], accion: string): Hallazgo[] {
  if (!ids.length) return hallazgos;
  const previo = hallazgos.find((h) => h.tipo === tipo);
  if (!previo) return [...hallazgos, { tipo, cantidad: ids.length, ids, accion }];
  const nuevos = ids.filter((id) => !previo.ids.includes(id));
  return hallazgos.map((h) => (h === previo ? { ...h, cantidad: h.cantidad + nuevos.length, ids: [...h.ids, ...nuevos] } : h));
}

/** Enmascara los teléfonos que la limpieza haya dejado completos y lo deja en el reporte. */
export function asegurarHogares(hogares: Hogar[], hallazgos: Hallazgo[]): HogaresSeguros {
  const corregidos: string[] = [];
  const seguros = hogares.map((hogar) => {
    const telefono = telefonoSeguro(hogar.telefono_enmascarado);
    if (!telefono.cambio) return hogar;
    corregidos.push(hogar.id_hogar);
    return { ...hogar, telefono_enmascarado: telefono.valor };
  });
  return { hogares: seguros, hallazgos: anotar(hallazgos, "dato_sensible", corregidos, "Teléfono completo: se guardó enmascarado") };
}

const esPosicion = (p: unknown): boolean =>
  Array.isArray(p) && p.length >= 2 && typeof p[0] === "number" && typeof p[1] === "number" && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

/** Un polígono con todos sus anillos cerrables (4 posiciones o más) o una línea de 2 posiciones o más, en grados. */
export function geometriaValida(geometria: unknown): boolean {
  if (typeof geometria !== "object" || geometria === null) return false;
  const { type, coordinates } = geometria as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(coordinates)) return false;
  if (type === "LineString") return coordinates.length >= 2 && coordinates.every(esPosicion);
  if (type === "Polygon") return coordinates.length >= 1 && coordinates.every((anillo) => Array.isArray(anillo) && anillo.length >= 4 && anillo.every(esPosicion));
  return false;
}

/** Descarta los elementos de zona con geometría mal formada y lo deja en el reporte. */
export function asegurarZonas(zonas: ZonasGeoJSON, hallazgos: Hallazgo[]): ZonasSeguras {
  const descartados: string[] = [];
  const features = zonas.features.filter((f, i) => {
    if (geometriaValida(f.geometry)) return true;
    descartados.push(String(f.id ?? f.properties?.id_zona ?? `elemento ${i + 1}`));
    return false;
  });
  return {
    zonas: { ...zonas, features },
    hallazgos: anotar(hallazgos, "fila_invalida", descartados, "Geometría mal formada (anillos o coordenadas): el elemento no se usó"),
  };
}
