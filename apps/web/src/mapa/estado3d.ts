// Estado y tiempos de "Simular amenazas" que no necesitan three.js: tipos de la escena, el reloj, los filtros, la calidad
// y el punto del ciclo de cada amenaza. Va aparte para que three.js (unos 190 KB comprimidos) se baje solo cuando el mapa
// pasa a 3D con los efectos activos (ver capaEscena3d en escena3d.ts), y no al abrir la página.

import type { Posicion } from "@cauce/contrato";

export interface Foco {
  id_zona: string;
  lngLat: Posicion;
  fase: number;
  /** Turno de encendido dentro de su zona (0: el primero, 1: el último): el fuego pasa de foco en foco. */
  orden: number;
}

export interface Ladera {
  id_zona: string;
  centro: Posicion;
  /** Radio de la zona de amenaza alta, en metros. */
  radio: number;
  /** Radio de la zona de amenaza media (m): el lodo no pasa de ahí. */
  radioMedia: number;
  /** Cuál de las cabeceras de la zona le toca (0: la más alta). */
  turno: number;
  /**
   * Desde lo alto de la zona alta, cuesta abajo por donde más cae el terreno, con puntos a distancia pareja.
   * Se calcula con el relieve cuando está disponible.
   */
  ruta: Posicion[] | null;
  /** Largo de la ruta (m). */
  largo: number;
  /** Altura del relieve en cada punto de la ruta. */
  alturas: number[];
}

export interface Rio {
  id_zona: string;
  /** Eje del cauce, con un punto cada pocos metros. */
  puntos: Posicion[];
  /** Normal del eje en cada punto (este, norte), unitaria. El lado izquierdo es el contrario a la normal. */
  normales: [number, number][];
  /** Metros recorridos hasta cada punto. */
  largo: number[];
  /** Del eje al borde de la franja alta, por punto: [lado izquierdo, lado derecho] (m). */
  alta: [number[], number[]];
  /** Del eje al borde de la franja media. */
  media: [number[], number[]];
}

export interface ZonaLluvia {
  id_zona: string;
  /** [oeste, sur, este, norte] */
  caja: [number, number, number, number];
  /** Borde de la zona (franja media): solo llueve dentro. */
  anillo: Posicion[];
}

export interface Escena3d {
  focos: Foco[];
  laderas: Ladera[];
  rios: Rio[];
  lluvias: ZonaLluvia[];
}

/** Reloj compartido con las capas de MapLibre: lo avanza el bucle de animación del mapa. */
export const reloj = { t: 0 };
/** Zonas que pasan los filtros (null: todas). Los efectos de otras zonas no se dibujan. */
export const filtroEscena: { zonas: Set<string> | null } = { zonas: null };
/** Zonas que tocan la pantalla (null: sin calcular). Las demás no se animan ni se dibujan: es trabajo que no se ve. */
export const enPantalla: { zonas: Set<string> | null } = { zonas: null };
/** Tema del mapa: en claro las llamas van con mezcla normal (la aditiva sobre fondo claro se lava a gris). */
export const apariencia = { oscuro: true };
/** Fracción de partículas que se dibuja (1: todas). El mapa la baja en equipos lentos; con menos de 0,5 no hay humo. */
export const calidad = { factor: 1 };
export const seVe = (id: string) => (!filtroEscena.zonas || filtroEscena.zonas.has(id)) && (!enPantalla.zonas || enPantalla.zonas.has(id));

export const suave = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
export const frac = (x: number) => x - Math.floor(x);

/** Medio ancho del cauce sin crecida (m). */
export const BASE_RIO = 6;
export const CICLO_AGUA = 12;
/**
 * Inundación: llueve, el agua llena la franja alta (a), se sostiene y baja. La franja media (b) queda sin agua: es
 * una franja de planeación de cientos de metros, mucho más de lo que se desborda un arroyo.
 */
export function estadoAgua(t: number) {
  const c = (t % CICLO_AGUA) / CICLO_AGUA;
  const baja = 1 - suave((c - 0.7) / 0.3);
  return {
    a: suave(c / 0.6) * baja,
    b: 0,
    sube: suave(c / 0.05) * (1 - suave((c - 0.62) / 0.08)),
    lluvia: suave(c / 0.04) * (1 - suave((c - 0.58) / 0.14)),
  };
}
/** Del eje a la orilla (m) en un punto del río cuyas franjas llegan a `alta` y `media`. */
export const orillaAgua = (alta: number, media: number, a: number, b: number) => BASE_RIO + (alta - BASE_RIO) * a + (media - alta) * b;

export const CICLO_DESLIZAMIENTO = 9;
/** Deslizamiento: se abre la grieta, el lodo baja (avance de 0 a 1) y todo se desvanece. */
export function estadoDeslizamiento(t: number) {
  const c = (t % CICLO_DESLIZAMIENTO) / CICLO_DESLIZAMIENTO;
  return {
    grieta: suave(c / 0.16),
    avance: suave((c - 0.18) / 0.5),
    visible: suave(c / 0.03) * (1 - suave((c - 0.86) / 0.14)),
  };
}

export const CICLO_FUEGO = 16;
/** Incendio: `c` es el punto del ciclo; al final todo se apaga a la vez. */
export function estadoFuego(t: number) {
  const c = (t % CICLO_FUEGO) / CICLO_FUEGO;
  return { c, apaga: 1 - suave((c - 0.88) / 0.12) };
}
/** Momento del ciclo en que prende el foco de turno `orden`. */
export const inicioFoco = (orden: number) => 0.02 + orden * 0.45;
/** Cuánto arde (0-1) el foco de turno `orden` en el punto `c` del ciclo. */
export const ardor = (orden: number, c: number) => suave((c - inicioFoco(orden)) / 0.08);

/** Medio ancho del abanico de lodo (m) en la fracción f de la ruta: angosto arriba, se abre al bajar. */
export const semiancho = (l: Ladera, f: number) => Math.min(l.radio * 0.5, l.largo * 0.3) * (0.22 + 0.6 * f);
