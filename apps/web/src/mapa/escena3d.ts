// Escena three.js de "Simular amenazas", como capa propia de MapLibre (comparte el contexto WebGL del mapa):
// - Inundación: cinta de agua pegada al terreno que llena la franja alta y luego la media, con lluvia sobre la zona.
// - Deslizamiento: grieta en lo alto, lengua de lodo que baja, rocas que ruedan y polvo en el frente.
// - Incendio: focos que se encienden uno tras otro, con llamas, chispas y humo.
// Agua y lodo son mallas con sombreador (el dibujo se calcula en la GPU). Llamas, chispas, humo, polvo y lluvia son
// tres nubes de puntos (tres llamadas de dibujo). La altura del relieve se consulta cada pocos segundos, no por cuadro.

import * as THREE from "three";
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapaML } from "maplibre-gl";
import type { Posicion } from "@cauce/contrato";
import { FRAG_AGUA, FRAG_DISCO, FRAG_GOTA, FRAG_LODO, VERT_CINTA, VERT_PARTICULAS } from "./sombreadores";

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
const seVe = (id: string) => (!filtroEscena.zonas || filtroEscena.zonas.has(id)) && (!enPantalla.zonas || enPantalla.zonas.has(id));

export const suave = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const frac = (x: number) => x - Math.floor(x);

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

const M_LAT = 110_540;
const ROCAS_POR_LADERA = 16;
const LLAMAS = 22;
const CHISPAS = 5;
const HUMOS = 7;
const POLVOS = 18;
const GOTAS = 360;
/** Columnas por lado en las cintas. */
const K = 3;
const COLS = 2 * (K + 1);
const SECCIONES_LODO = 48;

/** Medio ancho del abanico de lodo (m) en la fracción f de la ruta: angosto arriba, se abre al bajar. */
export const semiancho = (l: Ladera, f: number) => Math.min(l.radio * 0.5, l.largo * 0.3) * (0.22 + 0.6 * f);

/** Interpola la ruta en la fracción f (0-1): punto, altura y dirección. */
function enRuta(l: Ladera, f: number) {
  const ruta = l.ruta!;
  const x = Math.min(0.9999, Math.max(0, f)) * (ruta.length - 1);
  const i = Math.floor(x);
  const k = x - i;
  const a = ruta[i]!;
  const b = ruta[i + 1]!;
  return {
    lon: a[0] + (b[0] - a[0]) * k,
    lat: a[1] + (b[1] - a[1]) * k,
    alt: (l.alturas[i] ?? 0) + ((l.alturas[i + 1] ?? 0) - (l.alturas[i] ?? 0)) * k,
    dir: [b[0] - a[0], b[1] - a[1]] as const,
  };
}

/** Cinta de secciones transversales pegada al terreno. Cada lado tiene sus columnas (el eje va repetido). */
interface Cinta {
  id_zona: string;
  malla: THREE.Mesh;
  pos: Float32Array;
  lado: Float32Array;
  f: Float32Array;
  largo: Float32Array;
  dist: Float32Array;
  anchos: Float32Array;
  lngLat: Float64Array;
  secciones: number;
  /** Metros sobre el terreno. */
  alza: number;
}

function crearCinta(id_zona: string, secciones: number, material: THREE.Material, alza: number): Cinta {
  const n = secciones * COLS;
  const c: Cinta = {
    id_zona,
    malla: null as never,
    pos: new Float32Array(n * 3),
    lado: new Float32Array(n),
    f: new Float32Array(n),
    largo: new Float32Array(n),
    dist: new Float32Array(n),
    anchos: new Float32Array(n * 2),
    lngLat: new Float64Array(n * 2),
    secciones,
    alza,
  };
  const indices: number[] = [];
  for (let i = 0; i < secciones - 1; i++) {
    for (let j = 0; j < COLS - 1; j++) {
      if (j === K) continue; // entre las dos columnas del eje no hay cara
      const a = i * COLS + j;
      const b = a + COLS;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new THREE.BufferAttribute(c.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aLado", new THREE.BufferAttribute(c.lado, 1));
  geo.setAttribute("aF", new THREE.BufferAttribute(c.f, 1));
  geo.setAttribute("aLargo", new THREE.BufferAttribute(c.largo, 1));
  geo.setAttribute("aDist", new THREE.BufferAttribute(c.dist, 1));
  geo.setAttribute("aAnchos", new THREE.BufferAttribute(c.anchos, 2));
  c.malla = new THREE.Mesh(geo, material);
  c.malla.frustumCulled = false;
  return c;
}

/** Nube de puntos que se reescribe en cada cuadro. */
interface Nube {
  puntos: THREE.Points;
  material: THREE.ShaderMaterial;
  pos: Float32Array;
  tam: Float32Array;
  color: Float32Array;
}

function crearNube(n: number, fragmento: string): Nube {
  const total = Math.max(1, n);
  const nube = { pos: new Float32Array(total * 3), tam: new Float32Array(total), color: new Float32Array(total * 4) };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(nube.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aTam", new THREE.BufferAttribute(nube.tam, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aColor", new THREE.BufferAttribute(nube.color, 4).setUsage(THREE.DynamicDrawUsage));
  const material = new THREE.ShaderMaterial({
    uniforms: { uEscala: { value: 1 }, uMaximo: { value: 200 } },
    vertexShader: VERT_PARTICULAS,
    fragmentShader: fragmento,
    transparent: true,
    depthWrite: false,
  });
  const puntos = new THREE.Points(geo, material);
  puntos.frustumCulled = false;
  return { ...nube, puntos, material };
}

function poner(n: Nube, i: number, x: number, y: number, z: number, tam: number, r: number, g: number, b: number, a: number) {
  n.pos[i * 3] = x;
  n.pos[i * 3 + 1] = y;
  n.pos[i * 3 + 2] = z;
  n.tam[i] = tam;
  n.color[i * 4] = r;
  n.color[i * 4 + 1] = g;
  n.color[i * 4 + 2] = b;
  n.color[i * 4 + 3] = a;
}

function subir(n: Nube) {
  for (const a of Object.values(n.puntos.geometry.attributes)) (a as THREE.BufferAttribute).needsUpdate = true;
}

export function capaEscena3d(id: string, escena3d: Escena3d): CustomLayerInterface {
  let mapa: MapaML;
  let renderer: THREE.WebGLRenderer;
  const escena = new THREE.Scene();
  const camara = new THREE.Camera();
  const { focos, laderas, rios, lluvias } = escena3d;

  // Origen común: el centro de todos los elementos. Las posiciones van en metros respecto a él.
  const todos = [...focos.map((f) => f.lngLat), ...laderas.map((l) => l.centro), ...rios.map((r) => r.puntos[0]!)];
  const lons = todos.map((p) => p[0]);
  const lats = todos.map((p) => p[1]);
  const origen: Posicion = todos.length ? [(Math.min(...lons) + Math.max(...lons)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2] : [0, 0];
  const mEste = 111_320 * Math.cos((origen[1] * Math.PI) / 180);
  // La escena se coloca en el mapa con la escala de Mercator del origen, que estira igual el este y el norte: un grado
  // de latitud son 111.320 "metros de escena", no los 110.540 reales. Con los reales, lo que está a 3 km al norte o al
  // sur del origen quedaba corrido unos 20 m respecto a las capas del mapa (suelo quemado, zonas, inmuebles).
  const M_NORTE = 111_320;
  const local = (lon: number, lat: number) => [(lon - origen[0]) * mEste, -(lat - origen[1]) * M_NORTE] as const;

  /** Escribe la sección `i` de una cinta: eje, normal (este, norte) y lo que se abre a cada lado. */
  const seccion = (c: Cinta, i: number, eje: Posicion, normal: readonly [number, number], izq: number, der: number, f: number, largo: number, anchosIzq: readonly [number, number], anchosDer: readonly [number, number]) => {
    for (let j = 0; j < COLS; j++) {
      const derecha = j > K;
      const lado = derecha ? (j - K - 1) / K : -(1 - j / K);
      const d = lado * (derecha ? der : izq);
      const lon = eje[0] + (normal[0] * d) / mEste;
      const lat = eje[1] + (normal[1] * d) / M_LAT;
      const v = i * COLS + j;
      const [x, z] = local(lon, lat);
      c.pos[v * 3] = x;
      c.pos[v * 3 + 2] = z;
      c.lngLat[v * 2] = lon;
      c.lngLat[v * 2 + 1] = lat;
      c.lado[v] = lado === 0 ? (derecha ? 1e-4 : -1e-4) : lado;
      c.f[v] = f;
      c.largo[v] = largo;
      c.dist[v] = Math.abs(d);
      const anchos = derecha ? anchosDer : anchosIzq;
      c.anchos[v * 2] = anchos[0];
      c.anchos[v * 2 + 1] = anchos[1];
    }
  };
  const marcar = (c: Cinta) => {
    for (const a of Object.values(c.malla.geometry.attributes)) (a as THREE.BufferAttribute).needsUpdate = true;
  };

  // Agua: una cinta por cauce, hasta un poco más allá de la franja media (la orilla es irregular).
  const matAgua = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uBase: { value: BASE_RIO }, uSube: { value: 0 } },
    vertexShader: VERT_CINTA,
    fragmentShader: FRAG_AGUA,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  });
  const cintasAgua = rios.map((r) => {
    const c = crearCinta(r.id_zona, r.puntos.length, matAgua, 1.4);
    r.puntos.forEach((p, i) => {
      const [ai, ad] = [r.alta[0][i]!, r.alta[1][i]!];
      const [mi, md] = [r.media[0][i]!, r.media[1][i]!];
      seccion(c, i, p, r.normales[i]!, mi + 24, md + 24, i / (r.puntos.length - 1), r.largo[i]!, [ai, mi], [ad, md]);
    });
    return c;
  });

  // Lodo: una cinta por ladera, que se traza cuando el relieve da su ruta.
  const matLodo = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uAvance: { value: 0 }, uVisible: { value: 0 }, uGrieta: { value: 0 } },
    vertexShader: VERT_CINTA,
    fragmentShader: FRAG_LODO,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  });
  const cintasLodo = laderas.map((l) => crearCinta(l.id_zona, SECCIONES_LODO, matLodo, 1.8));
  const rutaTrazada: (Posicion[] | null)[] = laderas.map(() => null);
  const trazarLodo = (i: number) => {
    const l = laderas[i]!;
    const c = cintasLodo[i]!;
    const ruta = l.ruta!;
    const en = (f: number): Posicion => {
      const x = Math.min(0.9999, Math.max(0, f)) * (ruta.length - 1);
      const j = Math.floor(x);
      const [p, q] = [ruta[j]!, ruta[j + 1]!];
      return [p[0] + (q[0] - p[0]) * (x - j), p[1] + (q[1] - p[1]) * (x - j)];
    };
    for (let s = 0; s < SECCIONES_LODO; s++) {
      const f = s / (SECCIONES_LODO - 1);
      // La normal sale de la dirección de la ruta en ese tramo: la cinta sigue sus curvas.
      const [a, b] = [en(f - 0.05), en(f + 0.05)];
      const [tx, ty] = [(b[0] - a[0]) * mEste, (b[1] - a[1]) * M_LAT];
      const largo = Math.hypot(tx, ty) || 1;
      const w = semiancho(l, f);
      seccion(c, s, en(f), [-ty / largo, tx / largo], w, w, f, f * l.largo, [w, w], [w, w]);
    }
    marcar(c);
    rutaTrazada[i] = ruta;
  };
  for (const c of [...cintasAgua, ...cintasLodo]) escena.add(c.malla);
  for (const c of cintasLodo) c.malla.visible = false;

  // Rocas: icosaedros facetados en tonos de tierra.
  const matRoca = new THREE.MeshLambertMaterial({ flatShading: true });
  const nRocas = laderas.length * ROCAS_POR_LADERA;
  const rocas = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), matRoca, Math.max(1, nRocas));
  const tonos = [0x7d7770, 0x99928a, 0x5f5a54, 0x8a7d6c, 0x6e6457];
  const datosRocas = laderas.flatMap((_, i) =>
    Array.from({ length: ROCAS_POR_LADERA }, (_, k) => {
      rocas.setColorAt(i * ROCAS_POR_LADERA + k, new THREE.Color(tonos[(i + k) % tonos.length]!));
      // Cada roca se queda donde le toca (`parada`): al final hay un campo de escombros, no una fila en el frente.
      return { ladera: i, atraso: (k % 3) * 0.03, parada: 0.2 + 0.8 * (((k * 29) % 16) / 15), lado: ((k * 37) % 11) / 10 - 0.5, tam: 2.2 + ((k * 13) % 7) * 0.8 };
    }),
  );
  rocas.frustumCulled = false;
  rocas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rocas.count = nRocas;
  escena.add(rocas);
  escena.add(new THREE.HemisphereLight(0xfff4e0, 0x3a2a1a, 1.6), new THREE.DirectionalLight(0xffffff, 1.4));

  // Partículas. El orden de dibujo: humo y polvo, luego llamas y chispas, y la lluvia al final.
  const porFoco = LLAMAS + CHISPAS;
  const brillo = crearNube(focos.length * porFoco, FRAG_DISCO);
  const humo = crearNube(focos.length * HUMOS + laderas.length * POLVOS, FRAG_DISCO);
  const lluvia = crearNube(lluvias.length * GOTAS, FRAG_GOTA);
  humo.puntos.renderOrder = 2;
  brillo.puntos.renderOrder = 3;
  lluvia.puntos.renderOrder = 4;
  lluvia.material.uniforms.uMaximo!.value = 90;
  escena.add(humo.puntos, brillo.puntos, lluvia.puntos);

  /** Cuatro números fijos por partícula: cada una repite siempre su mismo recorrido. */
  const semillas = (n: number, semilla: number) => {
    const s = new Float32Array(Math.max(1, n) * 4);
    let x = semilla;
    for (let i = 0; i < s.length; i++) {
      x = (x * 16807) % 2147483647;
      s[i] = (x - 1) / 2147483646;
    }
    return s;
  };
  const sBrillo = semillas(focos.length * porFoco, 11);
  const sHumo = semillas(focos.length * HUMOS + laderas.length * POLVOS, 23);
  const sLluvia = semillas(lluvias.length * GOTAS, 37);

  // Sitio fijo de cada gota (este, sur en metros), repartido dentro del borde de su zona y no en su caja.
  const sitioGota = new Float32Array(Math.max(1, lluvias.length * GOTAS) * 2);
  lluvias.forEach((z, i) => {
    const dentro = (lon: number, lat: number) => {
      let si = false;
      for (let a = 0, b = z.anillo.length - 1; a < z.anillo.length; b = a++) {
        const [p, q] = [z.anillo[a]!, z.anillo[b]!];
        if (p[1] > lat !== q[1] > lat && lon < ((q[0] - p[0]) * (lat - p[1])) / (q[1] - p[1]) + p[0]) si = !si;
      }
      return si;
    };
    let x = 101 + i;
    const azar = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
    for (let k = 0; k < GOTAS; k++) {
      let [lon, lat] = [0, 0];
      for (let intento = 0; intento < 40; intento++) {
        lon = z.caja[0] + (z.caja[2] - z.caja[0]) * azar();
        lat = z.caja[1] + (z.caja[3] - z.caja[1]) * azar();
        if (z.anillo.length < 3 || dentro(lon, lat)) break;
      }
      const [gx, gz] = local(lon, lat);
      sitioGota[(i * GOTAS + k) * 2] = gx;
      sitioGota[(i * GOTAS + k) * 2 + 1] = gz;
    }
  });

  const alturaFoco = new Float32Array(focos.length);
  const alturaLluvia = new Float32Array(lluvias.length);
  // Altura del relieve (ya exagerada) bajo cada foco, cada cinta y cada ruta. Consultarla es caro (~0,3 ms por punto):
  // se hace por tandas de pocos milisegundos por cuadro, solo en una rejilla gruesa de cada cinta (el resto se
  // interpola), y se deja de consultar cuando una pasada completa no cambia nada.
  const MS_POR_CUADRO = 3;
  const muestreo = (c: Cinta) => {
    const filas: number[] = [];
    for (let i = 0; i < c.secciones; i += 3) filas.push(i);
    if (filas[filas.length - 1] !== c.secciones - 1) filas.push(c.secciones - 1);
    return { filas, alt: new Float32Array(filas.length * 3) };
  };
  const rejillas = new Map<Cinta, ReturnType<typeof muestreo>>();
  for (const c of [...cintasAgua, ...cintasLodo]) rejillas.set(c, muestreo(c));
  /** Pasa la rejilla gruesa (orilla, eje, orilla cada tres secciones) a todos los vértices. */
  const levantar = (c: Cinta) => {
    const { filas, alt } = rejillas.get(c)!;
    let p = 0;
    for (let i = 0; i < c.secciones; i++) {
      while (p < filas.length - 2 && filas[p + 1]! <= i) p++;
      const [a, b] = [filas[p]!, filas[Math.min(p + 1, filas.length - 1)]!];
      const k = b > a ? Math.min(1, (i - a) / (b - a)) : 0;
      const q = Math.min(p + 1, filas.length - 1);
      const en = (col: number) => alt[p * 3 + col]! + (alt[q * 3 + col]! - alt[p * 3 + col]!) * k;
      const [izq, centro, der] = [en(0), en(1), en(2)];
      for (let j = 0; j < COLS; j++) {
        const h = j <= K ? izq + (centro - izq) * (j / K) : centro + (der - centro) * ((j - K - 1) / K);
        c.pos[(i * COLS + j) * 3 + 1] = h + c.alza;
      }
    }
    (c.malla.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };
  let cola: (() => void)[] = [];
  let turno = 0;
  let cambio = 0;
  /** Mayor altura vista en la pasada: si todo da 0, el relieve aún no cargó y no se da por bueno. */
  let techo = 0;
  let dormida = false;
  let dormidaDesde = 0;
  let zoomPasada = -1;
  const despertar = () => {
    dormida = false;
    cola = [];
  };
  const armarPasada = () => {
    const altura = (lon: number, lat: number) => mapa.queryTerrainElevation([lon, lat]) ?? 0;
    const anotar = (destino: { [i: number]: number }, i: number, lon: number, lat: number) => () => {
      const h = altura(lon, lat);
      cambio = Math.max(cambio, Math.abs(h - (destino[i] ?? 0)));
      techo = Math.max(techo, Math.abs(h));
      destino[i] = h;
    };
    const centro = mapa.getCenter();
    const lejos = (lon: number, lat: number) => Math.hypot((lon - centro.lng) * mEste, (lat - centro.lat) * M_LAT);
    // Primero lo que está más cerca del centro de la vista.
    const grupos: { d: number; tareas: (() => void)[] }[] = [];
    for (const c of [...cintasAgua, ...cintasLodo.filter((_, i) => rutaTrazada[i])]) {
      const { filas, alt } = rejillas.get(c)!;
      const tareas: (() => void)[] = [];
      filas.forEach((fila, p) => {
        [0, K, COLS - 1].forEach((col, n) => {
          const v = fila * COLS + col;
          tareas.push(anotar(alt, p * 3 + n, c.lngLat[v * 2]!, c.lngLat[v * 2 + 1]!));
        });
      });
      tareas.push(() => levantar(c));
      const medio = Math.floor(c.secciones / 2) * COLS + K;
      grupos.push({ d: lejos(c.lngLat[medio * 2]!, c.lngLat[medio * 2 + 1]!), tareas });
    }
    laderas.forEach((l) => {
      if (!l.ruta) return;
      if (l.alturas.length !== l.ruta.length) l.alturas = l.ruta.map(() => 0);
      grupos.push({ d: lejos(l.centro[0], l.centro[1]) - 1, tareas: l.ruta.map((p, i) => anotar(l.alturas, i, p[0], p[1])) });
    });
    focos.forEach((f, i) => grupos.push({ d: lejos(f.lngLat[0], f.lngLat[1]), tareas: [anotar(alturaFoco, i, f.lngLat[0], f.lngLat[1])] }));
    lluvias.forEach((z, i) => {
      const [lon, lat] = [(z.caja[0] + z.caja[2]) / 2, (z.caja[1] + z.caja[3]) / 2];
      grupos.push({ d: lejos(lon, lat), tareas: [anotar(alturaLluvia, i, lon, lat)] });
    });
    cola = grupos.sort((a, b) => a.d - b.d).flatMap((g) => g.tareas);
    turno = 0;
    cambio = 0;
    techo = 0;
    zoomPasada = mapa.getZoom();
  };
  const consultarAlturas = () => {
    if (!mapa.getTerrain()) return;
    // Dormida: se vuelve a mirar si llegan teselas, cambia el zoom o, por si acaso, cada medio minuto.
    if (dormida && performance.now() - dormidaDesde < 30_000) return;
    dormida = false;
    if (turno >= cola.length) {
      // Pasada completa sin cambios y con alturas reales: el relieve ya está.
      if (cola.length && cambio < 0.3 && techo > 0.01) {
        dormida = true;
        dormidaDesde = performance.now();
        cola = [];
        return;
      }
      armarPasada();
    }
    const limite = performance.now() + MS_POR_CUADRO;
    while (turno < cola.length && performance.now() < limite) cola[turno++]!();
  };

  const auxiliar = new THREE.Object3D();
  const eje = new THREE.Vector3();
  const v4 = new THREE.Vector4();
  let escalaPuntos = 1;
  let oscuroPuesto: boolean | null = null;

  /** Píxeles que mide un metro a profundidad 1: con eso cada partícula pasa su tamaño de metros a píxeles. */
  const medirEscala = (matriz: THREE.Matrix4) => {
    const c = mapa.getCenter();
    const [x, z] = local(c.lng, c.lat);
    const lienzo = mapa.getCanvas();
    const proyectar = (px: number, py: number, pz: number) => {
      v4.set(px, py, pz, 1).applyMatrix4(matriz);
      return [(v4.x / v4.w) * lienzo.width * 0.5, (v4.y / v4.w) * lienzo.height * 0.5, v4.w] as const;
    };
    const o = proyectar(x, 0, z);
    if (o[2] <= 0) return;
    // La suma de los cuadrados de lo que miden tres ejes perpendiculares en pantalla es 2 veces el cuadrado de la escala.
    let suma = 0;
    for (const [dx, dy, dz] of [[10, 0, 0], [0, 10, 0], [0, 0, 10]] as const) {
      const p = proyectar(x + dx, dy, z + dz);
      suma += ((p[0] - o[0]) ** 2 + (p[1] - o[1]) ** 2) / 100;
    }
    escalaPuntos = Math.sqrt(suma / 2) * o[2];
  };

  return {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, gl) {
      mapa = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
      m.on("terrain", despertar);
      m.on("data", (e) => {
        const dato = e as { sourceId?: string; tile?: unknown; sourceDataType?: string };
        if (dato.sourceId === "relieve-terreno" && (dato.tile || dato.sourceDataType === "content")) despertar();
      });
      m.on("moveend", () => {
        if (Math.abs(m.getZoom() - zoomPasada) > 0.7) despertar();
      });
    },
    onRemove() {
      for (const c of [...cintasAgua, ...cintasLodo]) c.malla.geometry.dispose();
      for (const n of [brillo, humo, lluvia]) {
        n.puntos.geometry.dispose();
        n.material.dispose();
      }
      matAgua.dispose();
      matLodo.dispose();
      rocas.geometry.dispose();
      matRoca.dispose();
    },
    render(_gl, args: CustomRenderMethodInput) {
      const oscuro = apariencia.oscuro;
      if (oscuroPuesto !== oscuro) {
        oscuroPuesto = oscuro;
        brillo.material.blending = oscuro ? THREE.AdditiveBlending : THREE.NormalBlending;
        brillo.material.needsUpdate = true;
      }
      laderas.forEach((l, i) => {
        if (l.ruta && l.ruta !== rutaTrazada[i]) {
          trazarLodo(i);
          despertar();
        }
      });
      consultarAlturas();
      const t = reloj.t;
      const q = calidad.factor;

      // Agua.
      const agua = estadoAgua(t);
      matAgua.uniforms.uT!.value = t;
      matAgua.uniforms.uA!.value = agua.a;
      matAgua.uniforms.uB!.value = agua.b;
      matAgua.uniforms.uSube!.value = agua.sube;
      for (const c of cintasAgua) c.malla.visible = seVe(c.id_zona);

      // Lodo y rocas: las rocas van en el frente, un poco escalonadas, rebotan y giran según lo que avanzan.
      const lodo = estadoDeslizamiento(t);
      matLodo.uniforms.uT!.value = t;
      matLodo.uniforms.uAvance!.value = lodo.avance;
      matLodo.uniforms.uVisible!.value = lodo.visible;
      matLodo.uniforms.uGrieta!.value = lodo.grieta;
      cintasLodo.forEach((c, i) => (c.malla.visible = !!rutaTrazada[i] && seVe(c.id_zona)));
      datosRocas.forEach((r, j) => {
        const l = laderas[r.ladera]!;
        if (!l.ruta || lodo.visible <= 0.01 || lodo.avance <= 0.005 || !seVe(l.id_zona)) {
          auxiliar.scale.setScalar(0);
        } else {
          const f = Math.max(0, Math.min(lodo.avance - r.atraso, r.parada));
          const p = enRuta(l, f);
          const [x, z] = local(p.lon, p.lat);
          const [dx, dz] = [p.dir[0] * mEste, -p.dir[1] * M_LAT];
          const largo = Math.hypot(dx, dz) || 1;
          const lado = r.lado * 2 * semiancho(l, f) * 0.8;
          const recorrido = f * l.largo;
          const rueda = lodo.avance - r.atraso < r.parada && lodo.avance < 0.995 ? 1 : 0;
          const bote = Math.abs(Math.sin(recorrido / (r.tam * 2.2) + j)) * r.tam * 1.3 * rueda;
          auxiliar.position.set(x + (-dz / largo) * lado, p.alt + r.tam * 0.6 + bote, z + (dx / largo) * lado);
          eje.set(dz / largo, 0, -dx / largo);
          auxiliar.quaternion.setFromAxisAngle(eje, recorrido / r.tam);
          auxiliar.scale.setScalar(r.tam * Math.min(1, lodo.visible * 1.4) * Math.min(1, lodo.avance * 12));
        }
        auxiliar.updateMatrix();
        rocas.setMatrixAt(j, auxiliar.matrix);
        auxiliar.quaternion.identity();
      });
      rocas.instanceMatrix.needsUpdate = true;

      // Fuego: llamas que suben y se enrojecen, chispas y humo que el viento lleva al este.
      const fuego = estadoFuego(t);
      const conHumo = q >= 0.5;
      const gris = oscuro ? 0.44 : 0.3;
      focos.forEach((f, i) => {
        const [fx, fz] = local(f.lngLat[0], f.lngLat[1]);
        const fy = alturaFoco[i]!;
        const arde = seVe(f.id_zona) ? ardor(f.orden, fuego.c) * fuego.apaga : 0;
        // Cada foco crece mientras arde: de una fogata a un frente de varios metros.
        const madura = suave((fuego.c - inicioFoco(f.orden)) / 0.3);
        const radio = 5 + 9 * madura;
        for (let k = 0; k < LLAMAS; k++) {
          const n = i * porFoco + k;
          if (arde <= 0.01 || k >= LLAMAS * q) {
            brillo.tam[n] = 0;
            continue;
          }
          const [s0, s1, s2, s3] = [sBrillo[n * 4]!, sBrillo[n * 4 + 1]!, sBrillo[n * 4 + 2]!, sBrillo[n * 4 + 3]!];
          const u = frac(t / (0.7 + 0.5 * s1) + s0);
          const r = radio * Math.sqrt(s3) * (1 - 0.7 * u);
          const ang = s2 * 6.2832;
          const tibio = Math.min(1, u / 0.3);
          const frio = Math.max(0, (u - 0.3) / 0.7);
          poner(
            brillo,
            n,
            fx + Math.cos(ang) * r + 3 * u,
            fy + 1.5 + u * (13 + 12 * s1) * (0.5 + 0.5 * arde),
            fz + Math.sin(ang) * r,
            (21 - 15 * u) * (0.75 + 0.5 * s3) * arde,
            // En claro no hay mezcla aditiva: sobre el suelo pálido el amarillo se pierde, así que la llama va más
            // roja, más opaca y aguanta más antes de desvanecerse.
            oscuro ? 1 - 0.15 * frio : 1 - 0.22 * frio,
            oscuro ? 0.96 - 0.34 * tibio - 0.46 * frio : 0.7 - 0.36 * tibio - 0.26 * frio,
            oscuro ? 0.62 - 0.5 * tibio - 0.09 * frio : 0.1 - 0.08 * tibio,
            Math.min(1, u * 10) * (oscuro ? (1 - u) * 0.8 : 1 - u * u),
          );
        }
        for (let k = 0; k < CHISPAS; k++) {
          const n = i * porFoco + LLAMAS + k;
          if (arde <= 0.01 || k >= CHISPAS * q) {
            brillo.tam[n] = 0;
            continue;
          }
          const [s0, s1, s2, s3] = [sBrillo[n * 4]!, sBrillo[n * 4 + 1]!, sBrillo[n * 4 + 2]!, sBrillo[n * 4 + 3]!];
          const u = frac(t / (1.5 + s1) + s0);
          poner(brillo, n, fx + Math.sin(u * 9 + s2 * 6.28) * 5 + 12 * u, fy + 4 + u * (35 + 25 * s3), fz + Math.cos(u * 7 + s3 * 6.28) * 5, (oscuro ? 1.9 : 2.6) * arde, oscuro ? 1 : 0.9, oscuro ? 0.8 : 0.28, oscuro ? 0.35 : 0.04, (1 - u) * arde);
        }
        for (let k = 0; k < HUMOS; k++) {
          const n = i * HUMOS + k;
          if (arde <= 0.01 || !conHumo) {
            humo.tam[n] = 0;
            continue;
          }
          const [s0, s1, s2, s3] = [sHumo[n * 4]!, sHumo[n * 4 + 1]!, sHumo[n * 4 + 2]!, sHumo[n * 4 + 3]!];
          const u = frac(t / (4.5 + 2 * s1) + s0);
          poner(
            humo,
            n,
            fx + u * 45 + Math.sin(u * 5 + s2 * 6.28) * 6,
            fy + 10 + u * 85,
            fz - u * 12 + Math.cos(u * 4 + s3 * 6.28) * 6,
            (12 + 36 * u) * Math.sqrt(arde),
            gris,
            gris * 0.97,
            gris * 0.94,
            0.46 * Math.min(1, u * 6) * (1 - u) * arde,
          );
        }
      });

      // Polvo: bocanadas que nacen en el frente del lodo (y unas pocas en la grieta antes de que ceda).
      const basePolvo = focos.length * HUMOS;
      laderas.forEach((l, i) => {
        for (let k = 0; k < POLVOS; k++) {
          const n = basePolvo + i * POLVOS + k;
          humo.tam[n] = 0;
          if (!l.ruta || !seVe(l.id_zona) || k >= POLVOS * q) continue;
          const [s0, s1, s2, s3] = [sHumo[n * 4]!, sHumo[n * 4 + 1]!, sHumo[n * 4 + 2]!, sHumo[n * 4 + 3]!];
          const vida = 1.4 + 0.8 * s1;
          const u = frac(t / vida + s0);
          const nace = estadoDeslizamiento(t - u * vida);
          const baja = nace.avance > 0.01 && nace.avance < 0.985;
          const agrieta = !baja && nace.avance <= 0.01 && nace.grieta > 0.25 && k % 4 === 0;
          if (!baja && !agrieta) continue;
          const f = baja ? nace.avance : 0.035;
          const p = enRuta(l, f);
          const [x, z] = local(p.lon, p.lat);
          const [dx, dz] = [p.dir[0] * mEste, -p.dir[1] * M_LAT];
          const largo = Math.hypot(dx, dz) || 1;
          const lado = (s2 * 2 - 1) * semiancho(l, f) * (agrieta ? nace.grieta : 0.9);
          const tam = agrieta ? 6 + 10 * u : 12 + 26 * u;
          const tono = oscuro ? 0.78 : 0.62;
          poner(humo, n, x + (-dz / largo) * lado + (s3 - 0.5) * 8, p.alt + 3 + u * (agrieta ? 8 : 20), z + (dx / largo) * lado, tam, tono, tono * 0.88, tono * 0.72, (agrieta ? 0.3 : 0.42) * Math.min(1, u * 6) * (1 - u) * nace.visible);
        }
      });

      // Lluvia sobre las zonas de inundación, mientras sube el agua.
      const [gr, gg, gb] = oscuro ? [0.74, 0.86, 1] : [0.2, 0.36, 0.58];
      lluvias.forEach((z, i) => {
        const fuerza = seVe(z.id_zona) ? agua.lluvia : 0;
        const piso = alturaLluvia[i]!;
        for (let k = 0; k < GOTAS; k++) {
          const n = i * GOTAS + k;
          if (fuerza <= 0.01 || k >= GOTAS * q) {
            lluvia.tam[n] = 0;
            continue;
          }
          const [s0, s3] = [sLluvia[n * 4]!, sLluvia[n * 4 + 3]!];
          const u = frac(t * (0.75 + 0.35 * s3) + s0);
          // La gota cae un poco inclinada y toca el suelo en su sitio.
          poner(lluvia, n, sitioGota[n * 2]! + (1 - u) * 14, piso + 150 * (1 - u), sitioGota[n * 2 + 1]!, 16, gr, gg, gb, 0.62 * fuerza);
        }
      });
      subir(brillo);
      subir(humo);
      subir(lluvia);

      const o = MercatorCoordinate.fromLngLat(origen, 0);
      const s = o.meterInMercatorCoordinateUnits();
      const modelo = new THREE.Matrix4()
        .makeTranslation(o.x, o.y, o.z)
        .scale(new THREE.Vector3(s, -s, s))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camara.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(modelo);
      medirEscala(camara.projectionMatrix);
      for (const n of [brillo, humo, lluvia]) n.material.uniforms.uEscala!.value = escalaPuntos;
      renderer.resetState();
      renderer.render(escena, camara);
    },
  };
}
