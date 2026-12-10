// Consulta pública: «¿vivo en una zona de riesgo?». La dirección se resuelve en el navegador, sin mandarla a ningún
// servicio: «Calle 72 # 41C-64» es la esquina de la Calle 72 con la Carrera 41C (de public/esquinas.json, sacado de
// OpenStreetMap por scripts/esquinas-osm.mjs) corrida 64 m hacia la esquina siguiente, como se numeran las placas en
// Colombia. La idea es la de Paradero (MIT), reescrita aquí. Módulo puro: lo prueba ubicar.test.ts.

import type { TipoAmenaza, ZonasGeoJSON } from "@cauce/contrato";

/** Clave de vía → vía que la cruza → [lon, lat]. Clave: tipo (c calle, k carrera, d diagonal, t transversal) + número. */
export type Esquinas = Record<string, Record<string, [number, number]>>;

export interface DireccionLeida {
  /** Vía de la placa: «c72». */
  via: string;
  /** Vía que la cruza: «k41c». */
  cruce: string;
  /** Metros desde la esquina (lo que va después del guion); null si no vino. */
  placa: number | null;
}

export interface Lugar {
  lon: number;
  lat: number;
  /** Cómo se encontró, para decirlo en pantalla: «Calle 72 con Carrera 41C», «barrio Las Nieves», «tu ubicación». */
  descripcion: string;
  /** Falso cuando se usó una vía parecida (otra letra) o el centro de un barrio: el punto es aproximado. */
  exacto: boolean;
  /** Llevar el mapa al punto (búsqueda y GPS); un toque o un arrastre en el mapa ya está a la vista. */
  volar?: boolean;
}

const TIPOS: [RegExp, string][] = [
  [/^(calle|cll|cl|clle|call)$/, "c"],
  [/^(carrera|cra|cr|kra|kr|k|carr|crr)$/, "k"],
  [/^(diagonal|dg|diag|dig)$/, "d"],
  [/^(transversal|tv|tr|trans|transv|tranv|trv)$/, "t"],
];
const NOMBRE_TIPO: Record<string, string> = { c: "Calle", k: "Carrera", d: "Diagonal", t: "Transversal" };

export const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** «c72» → «Calle 72»; «k21bbis» → «Carrera 21B Bis». */
export function nombreVia(clave: string): string {
  const m = clave.match(/^([ckdt])(\d+)([a-h])?(bis)?$/);
  if (!m) return clave;
  return `${NOMBRE_TIPO[m[1]!]} ${m[2]}${m[3]?.toUpperCase() ?? ""}${m[4] ? " Bis" : ""}`;
}

/**
 * Lee una dirección colombiana: «Calle 72 # 41C-64», «Cra 41C No. 72-10», «cl 45d 1f 32», «Avenida Carrera 46 # 53-20».
 * Devuelve null si no tiene la forma «vía número # número».
 */
export function leerDireccion(texto: string): DireccionLeida | null {
  const s = sinTildes(texto)
    .replace(/\b(?:n[°º]|no|numero|nro)\b\.?|\bn[°º]/g, " # ")
    .replace(/[#\-.,]/g, (c) => (c === "-" ? " - " : c === "#" ? " # " : " "))
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  const palabras = s.split(" ").filter((p) => p !== "av" && p !== "avenida" && p !== "avda");
  let tipo: string | null = null;
  let i = 0;
  for (; i < palabras.length; i++) {
    const t = TIPOS.find(([re]) => re.test(palabras[i]!));
    if (t) {
      tipo = t[1];
      i++;
      break;
    }
  }
  if (!tipo) return null;
  // Número de vía con letra y «bis» opcionales; luego el cruce igual; luego la placa.
  const numero = (): string | null => {
    if (!/^\d{1,3}$/.test(palabras[i] ?? "")) return null;
    let n = palabras[i++]!;
    if (/^[a-h]$/.test(palabras[i] ?? "")) n += palabras[i++];
    if (palabras[i] === "bis") {
      n += "bis";
      i++;
      // «21 Bis A»: la letra después del bis no cambia la vía para ubicarla.
      if (/^[a-h]$/.test(palabras[i] ?? "")) i++;
    }
    return n;
  };
  const via = numero();
  if (!via) return null;
  if (palabras[i] === "#") i++;
  const cruce = numero();
  if (!cruce) return null;
  if (palabras[i] === "-") i++;
  const placa = /^\d{1,3}$/.test(palabras[i] ?? "") ? Number(palabras[i]) : null;
  const tipoCruce = tipo === "c" || tipo === "d" ? "k" : "c";
  return { via: tipo + via, cruce: tipoCruce + cruce, placa };
}

/** Las vías que cruzan a una calle son carreras o transversales, y al revés. */
const familia = (clave: string) => (clave[0] === "c" || clave[0] === "d" ? ["c", "d"] : ["k", "t"]);
const base = (clave: string) => clave.match(/^[ckdt](\d+)/)?.[1] ?? "";
/** Orden de una vía en la numeración: 41 < 41A < 41B < 41B Bis < 42. */
function orden(clave: string): number {
  const m = clave.match(/^[ckdt](\d+)([a-h])?(bis)?$/);
  if (!m) return NaN;
  return Number(m[1]) + (m[2] ? (m[2].charCodeAt(0) - 96) * 0.1 : 0) + (m[3] ? 0.05 : 0);
}

/** La vía del archivo más parecida a la pedida: la misma, la misma con el otro tipo (calle ↔ diagonal) o el mismo número con otra letra. */
function parecida(clave: string, disponibles: string[]): { clave: string; exacta: boolean } | null {
  if (disponibles.includes(clave)) return { clave, exacta: true };
  const otros = familia(clave).map((t) => t + clave.slice(1));
  const mismoNumero = otros.find((c) => disponibles.includes(c));
  if (mismoNumero) return { clave: mismoNumero, exacta: true };
  const n = base(clave);
  const candidatas = disponibles.filter((c) => familia(c)[0] === familia(clave)[0] && base(c) === n).sort((a, b) => Math.abs(orden(a) - orden(clave)) - Math.abs(orden(b) - orden(clave)));
  return candidatas[0] ? { clave: candidatas[0], exacta: false } : null;
}

const M_POR_GRADO = 111_320;
/** Distancia en metros entre dos puntos cercanos (proyección plana; sobra a la escala de una ciudad). */
export function metros(a: [number, number], b: [number, number]): number {
  const cos = Math.cos(((a[1] + b[1]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * cos, a[1] - b[1]) * M_POR_GRADO;
}

/** Ubica una dirección leída en las esquinas: la esquina y, con placa, el punto corrido hacia la esquina siguiente. */
export function ubicarDireccion(d: DireccionLeida, esquinas: Esquinas): Lugar | null {
  const via = parecida(d.via, Object.keys(esquinas));
  if (!via) return null;
  const cruces = esquinas[via.clave]!;
  const cruce = parecida(d.cruce, Object.keys(cruces));
  if (!cruce) return null;
  const esquina = cruces[cruce.clave]!;
  let punto = esquina;
  if (d.placa) {
    // La esquina siguiente sobre la misma vía: la de numeración inmediatamente mayor.
    const siguiente = Object.keys(cruces)
      .filter((c) => familia(c)[0] === familia(cruce.clave)[0] && orden(c) > orden(cruce.clave))
      .sort((a, b) => orden(a) - orden(b))[0];
    if (siguiente) {
      const otra = cruces[siguiente]!;
      const largo = metros(esquina, otra);
      // Una cuadra rara vez pasa de 150 m; si la siguiente queda muy lejos, falta una vía en el mapa y no se corre.
      if (largo > 0 && largo < 250) {
        const f = Math.min(d.placa / largo, 0.9);
        punto = [esquina[0] + (otra[0] - esquina[0]) * f, esquina[1] + (otra[1] - esquina[1]) * f];
      }
    }
  }
  return {
    lon: punto[0],
    lat: punto[1],
    descripcion: `${nombreVia(via.clave)} con ${nombreVia(cruce.clave)}`,
    exacto: via.exacta && cruce.exacta,
  };
}

// ---------- ¿En qué zona cae? ----------

export interface ZonaDelPunto {
  id_zona: string;
  nombre_zona: string;
  tipo_amenaza: TipoAmenaza;
  /** dentro: en el área de amenaza alta o media; cerca: a menos de CERCA_M del borde. */
  relacion: "alta" | "media" | "cerca";
  /** Metros al borde de la zona (0 si está adentro). */
  distancia: number;
}

/** Hasta dónde se avisa «estás cerca»: una crecida o un deslizamiento no respetan el borde dibujado. */
export const CERCA_M = 300;

type Anillo = [number, number][];

function dentro([x, y]: [number, number], anillo: Anillo): boolean {
  let adentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]!;
    const [xj, yj] = anillo[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}

function distanciaSegmento(p: [number, number], a: [number, number], b: [number, number]): number {
  const cos = Math.cos(p[1] * (Math.PI / 180));
  const [px, py, ax, ay, bx, by] = [p[0] * cos, p[1], a[0] * cos, a[1], b[0] * cos, b[1]];
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * M_POR_GRADO;
}

/**
 * Las zonas de amenaza que tocan un punto, de la más seria a la menos: adentro del área alta, adentro del área media y
 * cerca del borde. Una casa puede estar en dos zonas (una inundación y un deslizamiento): salen las dos.
 */
export function zonasDelPunto(zonas: ZonasGeoJSON, lon: number, lat: number): ZonaDelPunto[] {
  const p: [number, number] = [lon, lat];
  const porZona = new Map<string, ZonaDelPunto>();
  const rango = { alta: 0, media: 1, cerca: 2 } as const;
  for (const f of zonas.features) {
    if (f.geometry.type !== "Polygon" || f.properties.elemento !== "zona") continue;
    const anillos = f.geometry.coordinates as Anillo[];
    const exterior = anillos[0]!;
    const adentro = dentro(p, exterior) && !anillos.slice(1).some((h) => dentro(p, h));
    let distancia = 0;
    if (!adentro) {
      distancia = Infinity;
      for (let i = 1; i < exterior.length; i++) distancia = Math.min(distancia, distanciaSegmento(p, exterior[i - 1]!, exterior[i]!));
      if (distancia > CERCA_M) continue;
    }
    const relacion = adentro ? (f.properties.nivel_amenaza === "alta" ? "alta" : "media") : "cerca";
    const previa = porZona.get(f.properties.id_zona);
    if (previa && (rango[previa.relacion] < rango[relacion] || (previa.relacion === relacion && previa.distancia <= distancia))) continue;
    porZona.set(f.properties.id_zona, { id_zona: f.properties.id_zona, nombre_zona: f.properties.nombre_zona, tipo_amenaza: f.properties.tipo_amenaza, relacion, distancia: Math.round(distancia) });
  }
  return [...porZona.values()].sort((a, b) => rango[a.relacion] - rango[b.relacion] || a.distancia - b.distancia);
}

// ---------- Barrios ----------

export interface BarrioPunto {
  nombre: string;
  lon: number;
  lat: number;
}

/** Busca un barrio por nombre, sin tildes ni mayúsculas: primero el que empieza igual, luego el que lo contiene. */
export function buscarBarrio(texto: string, barrios: BarrioPunto[]): BarrioPunto | null {
  const q = sinTildes(texto).replace(/^barrio\s+/, "").trim();
  if (q.length < 3) return null;
  const norm = barrios.map((b) => ({ b, n: sinTildes(b.nombre) }));
  return norm.find((x) => x.n === q)?.b ?? norm.find((x) => x.n.startsWith(q))?.b ?? norm.find((x) => x.n.includes(q))?.b ?? null;
}
