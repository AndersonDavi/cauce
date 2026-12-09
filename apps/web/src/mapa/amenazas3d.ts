// "Simular amenazas" en la vista 3D. Animación ilustrativa, sin física, sobre las zonas del sample.
// - Inundación: llueve y el río se desborda desde el cauce, primero hasta el borde de la franja de amenaza alta y
//   luego hasta el de la media, y baja. El agua es una cinta pegada al terreno (three.js, con sombreador).
// - Deslizamiento: con el relieve se busca hacia dónde baja la ladera. Se abre una grieta en lo alto y una lengua de
//   lodo baja, se abre y se detiene en el borde de la zona media, con rocas y polvo en su frente.
// - Incendio: el fuego pasa de foco en foco (llamas, chispas y humo) y deja el suelo quemado.
// Los inmuebles que alcanza cada amenaza cambian de color mientras dura.

import type { ExpressionSpecification, Map as MapaML } from "maplibre-gl";
import type { FeatureCollection, Inmueble, Posicion, Punto, ZonasGeoJSON } from "@cauce/contrato";
import { BASE_RIO, ardor, capaEscena3d, estadoAgua, estadoDeslizamiento, estadoFuego, filtroEscena, inicioFoco, orillaAgua, reloj, semiancho, type Escena3d, type Rio } from "./escena3d";

const M_LAT = 110_540;
const mEste = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Generador pseudoaleatorio con semilla: los focos caen siempre en el mismo lugar. */
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Eje del cauce con un punto cada `paso` metros (como mucho 140 puntos). */
function remuestrear(linea: Posicion[], paso: number): Posicion[] {
  const k = mEste(linea[0]![1]);
  const tramos = linea.slice(1).map((p, i) => Math.hypot((p[0] - linea[i]![0]) * k, (p[1] - linea[i]![1]) * M_LAT));
  const total = tramos.reduce((s, x) => s + x, 0);
  const n = Math.max(2, Math.min(140, Math.ceil(total / paso) + 1));
  const puntos: Posicion[] = [];
  let [i, antes] = [0, 0];
  for (let j = 0; j < n; j++) {
    const d = (total * j) / (n - 1);
    while (i < tramos.length - 1 && antes + tramos[i]! < d) antes += tramos[i++]!;
    const f = Math.min(1, (d - antes) / (tramos[i] || 1));
    puntos.push([linea[i]![0] + (linea[i + 1]![0] - linea[i]![0]) * f, linea[i]![1] + (linea[i + 1]![1] - linea[i]![1]) * f]);
  }
  return puntos;
}

/** Metros desde `p`, en la dirección `n` (este, norte), hasta salir del polígono. 0 si `p` está fuera. */
function alcance(p: Posicion, n: readonly [number, number], anillo: Posicion[] | null, k: number) {
  if (!anillo) return 0;
  let cruces = 0;
  let cerca = Infinity;
  for (let i = 0; i < anillo.length - 1; i++) {
    const [ax, ay] = [(anillo[i]![0] - p[0]) * k, (anillo[i]![1] - p[1]) * M_LAT];
    const [ex, ey] = [(anillo[i + 1]![0] - p[0]) * k - ax, (anillo[i + 1]![1] - p[1]) * M_LAT - ay];
    const det = ex * n[1] - ey * n[0];
    if (Math.abs(det) < 1e-9) continue;
    const s = (ex * ay - ey * ax) / det;
    const u = (n[0] * ay - n[1] * ax) / det;
    if (s <= 0 || u < 0 || u >= 1) continue;
    cruces++;
    cerca = Math.min(cerca, s);
  }
  return cruces % 2 === 1 ? Math.min(cerca, 600) : 0;
}

/** Media móvil: quita los saltos de ancho entre secciones vecinas. */
const alisar = (v: number[]) =>
  v.map((_, i) => {
    const tramo = v.slice(Math.max(0, i - 2), i + 3);
    return tramo.reduce((s, x) => s + x, 0) / tramo.length;
  });

/** Inmueble que una amenaza puede alcanzar, con lo necesario para saber cuándo. */
type Expuesto =
  | { id: string; id_zona: string; tipo: "agua"; d: number; alta: number; media: number }
  | { id: string; id_zona: string; tipo: "lodo"; ladera: number; lngLat: Posicion }
  | { id: string; id_zona: string; tipo: "fuego"; orden: number };

export interface DatosAmenazas3d {
  brasas: FeatureCollection<Punto, { id_zona: string; fase: number; orden: number }>;
  escena: Escena3d;
  expuestos: Expuesto[];
  /** Lo que tiene puesto cada inmueble alcanzado ("agua", "lodo" o "fuego"). */
  afectados: Map<string, string>;
  /** Intentos de calcular las rutas de las laderas (se espera a que llegue el relieve). */
  intentosRutas: number;
  /** Caja [oeste, sur, este, norte] de cada zona: sin ninguna en pantalla no se anima nada. */
  cajas: { id_zona: string; caja: [number, number, number, number] }[];
}

const FOCOS_POR_ZONA = 14;
/** Un inmueble a menos de estos metros de un foco encendido cuenta como alcanzado por el incendio. */
const RADIO_FUEGO = 70;

export function datosAmenazas3d(zonas: ZonasGeoJSON, inmuebles: Inmueble[]): DatosAmenazas3d {
  const brasas: DatosAmenazas3d["brasas"] = { type: "FeatureCollection", features: [] };
  const escena: Escena3d = { focos: [], laderas: [], rios: [], lluvias: [] };
  const expuestos: Expuesto[] = [];
  const r = azar(7);
  const poligono = (id: string, nivel: string) => {
    const f = zonas.features.find((z) => z.properties.id_zona === id && z.properties.elemento === "zona" && z.properties.nivel_amenaza === nivel);
    return f?.geometry.type === "Polygon" ? f.geometry.coordinates[0]! : null;
  };
  const deZona = (id: string) => inmuebles.filter((i) => i.id_zona === id);

  for (const f of zonas.features) {
    const p = f.properties;
    // Río: en cada punto del eje, cuánto hay hasta el borde de la franja alta y de la media, a cada lado.
    if (p.elemento === "cauce" && f.geometry.type === "LineString" && f.geometry.coordinates.length > 1) {
      const puntos = remuestrear(f.geometry.coordinates, 18);
      const k = mEste(puntos[0]![1]);
      const metros = (a: Posicion, b: Posicion) => [(b[0] - a[0]) * k, (b[1] - a[1]) * M_LAT] as const;
      const normales = puntos.map((_, i): [number, number] => {
        const [tx, ty] = metros(puntos[Math.max(0, i - 1)]!, puntos[Math.min(puntos.length - 1, i + 1)]!);
        const l = Math.hypot(tx, ty) || 1;
        return [-ty / l, tx / l];
      });
      const largo = puntos.map(() => 0);
      for (let i = 1; i < puntos.length; i++) largo[i] = largo[i - 1]! + Math.hypot(...metros(puntos[i - 1]!, puntos[i]!));
      const [anilloAlta, anilloMedia] = [poligono(p.id_zona, "alta"), poligono(p.id_zona, "media")];
      const lado = (signo: number, anillo: Posicion[] | null) => alisar(puntos.map((q, i) => alcance(q, [normales[i]![0] * signo, normales[i]![1] * signo], anillo, k)));
      const alta: Rio["alta"] = [lado(-1, anilloAlta).map((x) => Math.max(BASE_RIO, x)), lado(1, anilloAlta).map((x) => Math.max(BASE_RIO, x))];
      const media: Rio["media"] = [lado(-1, anilloMedia).map((x, i) => Math.max(alta[0][i]!, x)), lado(1, anilloMedia).map((x, i) => Math.max(alta[1][i]!, x))];
      escena.rios.push({ id_zona: p.id_zona, puntos, normales, largo, alta, media });
      for (const inm of deZona(p.id_zona)) {
        const q: Posicion = [inm.longitud, inm.latitud];
        let [mejor, d] = [0, Infinity];
        puntos.forEach((s, i) => {
          const x = Math.hypot(...metros(s, q));
          if (x < d) [mejor, d] = [i, x];
        });
        const [dx, dy] = metros(puntos[mejor]!, q);
        const derecha = dx * normales[mejor]![0] + dy * normales[mejor]![1] >= 0 ? 1 : 0;
        const [a, m] = [alta[derecha][mejor]!, media[derecha][mejor]!];
        if (d < m) expuestos.push({ id: inm.id_inmueble, id_zona: p.id_zona, tipo: "agua", d, alta: a, media: m });
      }
    }
    if (p.elemento !== "zona" || p.nivel_amenaza !== "alta" || f.geometry.type !== "Polygon") continue;
    const anillo = f.geometry.coordinates[0]!;
    const centro: Posicion = [anillo.reduce((s, v) => s + v[0], 0) / anillo.length, anillo.reduce((s, v) => s + v[1], 0) / anillo.length];
    const k = mEste(centro[1]);
    const lejos = (a: Posicion, b: Posicion) => Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * M_LAT);
    const radio = anillo.reduce((s, v) => s + lejos(v, centro), 0) / anillo.length;

    if (p.tipo_amenaza === "deslizamiento") {
      const media = poligono(p.id_zona, "media");
      const radioMedia = media ? media.reduce((s, v) => s + lejos(v, centro), 0) / media.length : radio * 1.6;
      for (const inm of deZona(p.id_zona)) expuestos.push({ id: inm.id_inmueble, id_zona: p.id_zona, tipo: "lodo", ladera: escena.laderas.length, lngLat: [inm.longitud, inm.latitud] });
      escena.laderas.push({ id_zona: p.id_zona, centro, radio, radioMedia, ruta: null, alturas: [] });
    }

    // Focos de fuego: pocos, separados entre sí y lejos de los inmuebles. Prenden en orden, del primero al más lejano.
    if (p.tipo_amenaza === "incendio_forestal") {
      const puestos: Posicion[] = [];
      for (let intento = 0; intento < 1500 && puestos.length < FOCOS_POR_ZONA; intento++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * radio * 0.85;
        const c: Posicion = [centro[0] + (Math.cos(a) * d) / k, centro[1] + (Math.sin(a) * d) / M_LAT];
        if (!puestos.every((q) => lejos(q, c) >= radio * 0.28)) continue;
        if (!inmuebles.every((i) => lejos([i.longitud, i.latitud], c) >= 15)) continue;
        puestos.push(c);
      }
      const maximo = Math.max(1, ...puestos.map((c) => lejos(c, puestos[0]!)));
      const focos = puestos.map((c) => ({ id_zona: p.id_zona, lngLat: c, fase: r() * Math.PI * 2, orden: lejos(c, puestos[0]!) / maximo }));
      for (const foco of focos) {
        escena.focos.push(foco);
        brasas.features.push({ type: "Feature", geometry: { type: "Point", coordinates: foco.lngLat }, properties: { id_zona: foco.id_zona, fase: foco.fase, orden: foco.orden } });
      }
      for (const inm of deZona(p.id_zona)) {
        const cerca = focos.filter((foco) => lejos(foco.lngLat, [inm.longitud, inm.latitud]) < RADIO_FUEGO);
        if (cerca.length) expuestos.push({ id: inm.id_inmueble, id_zona: p.id_zona, tipo: "fuego", orden: Math.min(...cerca.map((foco) => foco.orden)) });
      }
    }
  }
  const porZona = new Map<string, [number, number, number, number]>();
  for (const f of zonas.features) {
    const g = f.geometry;
    const puntos: Posicion[] = g.type === "Polygon" ? g.coordinates[0]! : g.type === "LineString" ? g.coordinates : [];
    const c = porZona.get(f.properties.id_zona) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of puntos) {
      c[0] = Math.min(c[0], x);
      c[1] = Math.min(c[1], y);
      c[2] = Math.max(c[2], x);
      c[3] = Math.max(c[3], y);
    }
    porZona.set(f.properties.id_zona, c);
  }
  const cajas = [...porZona].map(([id_zona, caja]) => ({ id_zona, caja }));
  // Llueve solo en las zonas de inundación, y solo dentro del borde de la zona.
  for (const { id_zona, caja } of cajas) {
    const anillo = poligono(id_zona, "media") ?? poligono(id_zona, "alta") ?? [];
    if (escena.rios.some((x) => x.id_zona === id_zona)) escena.lluvias.push({ id_zona, caja, anillo });
  }
  return { brasas, escena, expuestos, afectados: new Map(), intentosRutas: 0, cajas };
}

/** Ancho en metros → ancho en píxeles que sigue al zoom (teselas de 512 px; latitud de Barranquilla). */
function metros(expr: ExpressionSpecification | number): ExpressionSpecification {
  const mpp = (z: number) => (78_271.517 * Math.cos((11 * Math.PI) / 180)) / 2 ** z;
  return ["interpolate", ["exponential", 2], ["zoom"], 10, ["/", expr, mpp(10)], 22, ["/", expr, mpp(22)]] as ExpressionSpecification;
}

export function montarAmenazas3d(m: MapaML, d: DatosAmenazas3d, antesDe?: string) {
  if (m.getSource("brasas")) return;
  // Estilo nuevo: los inmuebles vuelven sin marca.
  d.afectados.clear();
  m.addSource("brasas", { type: "geojson", data: d.brasas as never });
  m.addLayer(
    {
      id: "quemado",
      type: "circle",
      source: "brasas",
      layout: { visibility: "none" },
      paint: { "circle-color": "#2b1408", "circle-radius": 0, "circle-blur": 0.5, "circle-opacity": 0, "circle-pitch-alignment": "map" },
    },
    antesDe,
  );
  m.addLayer(
    {
      id: "brasas",
      type: "circle",
      source: "brasas",
      layout: { visibility: "none" },
      paint: { "circle-color": "#ff7a1a", "circle-radius": metros(30), "circle-blur": 1, "circle-opacity": 0, "circle-pitch-alignment": "map" },
    },
    antesDe,
  );
  // La capa propia puede sobrevivir a un cambio de estilo: no se agrega dos veces.
  if (!m.getLayer("escena-3d")) m.addLayer(capaEscena3d("escena-3d", d.escena), antesDe);
}

export const CAPAS_AMENAZAS_3D = ["quemado", "brasas", "escena-3d"];

/**
 * Ruta de cada ladera: del punto más alto al más bajo de su borde, y un poco más allá (el lodo se sale de la zona).
 * Se recalcula cada pocos segundos: el relieve llega primero en teselas gruesas y luego en finas, y con las gruesas
 * lo alto y lo bajo pueden salir al revés. Si la ladera es plana, baja hacia el sur.
 */
function calcularRutas(m: MapaML, d: DatosAmenazas3d) {
  if (!m.getTerrain()) return;
  d.intentosRutas++;
  for (const l of d.escena.laderas) {
    const k = mEste(l.centro[1]);
    const borde = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      const p: Posicion = [l.centro[0] + (Math.cos(a) * l.radio) / k, l.centro[1] + (Math.sin(a) * l.radio) / M_LAT];
      return { p, h: m.queryTerrainElevation(p) ?? 0 };
    });
    const alto = borde.reduce((a, b) => (b.h > a.h ? b : a));
    const bajo = borde.reduce((a, b) => (b.h < a.h ? b : a));
    const plana = alto.h - bajo.h < 0.5;
    if (plana && (l.ruta || d.intentosRutas < 6)) continue;
    const desde = plana ? ([l.centro[0], l.centro[1] + l.radio / M_LAT] as Posicion) : alto.p;
    const hasta = plana ? ([l.centro[0], l.centro[1] - l.radio / M_LAT] as Posicion) : bajo.p;
    // Desde lo alto, cuesta abajo, hasta el borde de la zona media (raíz positiva de |desde + s·u − centro| = R).
    const [ux0, uy0] = [(hasta[0] - desde[0]) * k, (hasta[1] - desde[1]) * M_LAT];
    const lu = Math.hypot(ux0, uy0) || 1;
    const [ux, uy] = [ux0 / lu, uy0 / lu];
    const [px, py] = [(desde[0] - l.centro[0]) * k, (desde[1] - l.centro[1]) * M_LAT];
    const R = l.radioMedia * 0.97;
    const bq = px * ux + py * uy;
    const sFin = -bq + Math.sqrt(Math.max(0, bq * bq - (px * px + py * py - R * R)));
    const fin: Posicion = [desde[0] + (ux * sFin) / k, desde[1] + (uy * sFin) / M_LAT];
    const anterior = l.ruta?.[0];
    if (anterior && anterior[0] === desde[0] && anterior[1] === desde[1]) continue;
    // Ruta nueva (otro arreglo): la escena vuelve a trazar la cinta de lodo.
    l.ruta = Array.from({ length: 12 }, (_, i) => [desde[0] + ((fin[0] - desde[0]) * i) / 11, desde[1] + ((fin[1] - desde[1]) * i) / 11] as Posicion);
    l.alturas = [];
  }
}

let ultimaRuta = 0;
let cuadros = 0;

/** ¿Hay alguna zona de amenaza (de las que pasan los filtros) en pantalla? Si no, no vale la pena animar. */
export function hayAmenazasEnVista(m: MapaML, d: DatosAmenazas3d, zonas: Set<string> | null) {
  const v = m.getBounds();
  const [o, s, e, n] = [v.getWest(), v.getSouth(), v.getEast(), v.getNorth()];
  return d.cajas.some(({ id_zona, caja }) => (!zonas || zonas.has(id_zona)) && caja[0] < e && caja[2] > o && caja[1] < n && caja[3] > s);
}

/** Marca en el mapa los inmuebles que cada amenaza alcanza en el instante `t` (solo se escribe lo que cambia). */
function marcarAfectados(m: MapaML, d: DatosAmenazas3d, t: number) {
  if (!m.getSource("huellas")) return;
  const agua = estadoAgua(t);
  const lodo = estadoDeslizamiento(t);
  const fuego = estadoFuego(t);
  for (const e of d.expuestos) {
    let alcanzado = false;
    if (filtroEscena.zonas && !filtroEscena.zonas.has(e.id_zona)) {
      // zona filtrada: sin marca
    } else if (e.tipo === "agua") {
      alcanzado = e.d < orillaAgua(e.alta, e.media, agua.a, agua.b) - 2;
    } else if (e.tipo === "fuego") {
      alcanzado = ardor(e.orden, fuego.c) * fuego.apaga > 0.5;
    } else {
      const l = d.escena.laderas[e.ladera]!;
      if (l.ruta && lodo.visible > 0.5) {
        const k = mEste(l.centro[1]);
        const [a, b] = [l.ruta[0]!, l.ruta[l.ruta.length - 1]!];
        const [ux, uy] = [(b[0] - a[0]) * k, (b[1] - a[1]) * M_LAT];
        const [px, py] = [(e.lngLat[0] - a[0]) * k, (e.lngLat[1] - a[1]) * M_LAT];
        const largo = Math.hypot(ux, uy) || 1;
        const f = (px * ux + py * uy) / (largo * largo);
        alcanzado = f > 0 && f < lodo.avance && Math.abs(px * uy - py * ux) / largo < semiancho(l, f) * 0.85;
      }
    }
    const ahora = alcanzado ? e.tipo : "";
    if ((d.afectados.get(e.id) ?? "") === ahora) continue;
    if (ahora) d.afectados.set(e.id, ahora);
    else d.afectados.delete(e.id);
    m.setFeatureState({ source: "huellas", id: e.id }, { afectado: ahora });
  }
}

/** Al apagar la simulación: los inmuebles vuelven al color de su nivel. */
export function limpiarAfectados(m: MapaML, d: DatosAmenazas3d) {
  if (m.getSource("huellas")) for (const id of d.afectados.keys()) m.setFeatureState({ source: "huellas", id }, { afectado: "" });
  d.afectados.clear();
}

/** Dibuja el instante `t` (segundos). */
export function cuadroAmenazas3d(m: MapaML, d: DatosAmenazas3d, t: number) {
  if (!m.getLayer("brasas")) return;
  reloj.t = t;
  const ahora = performance.now();
  // Las rutas se afinan mientras llega el relieve; después basta con mirarlas de vez en cuando.
  if (ahora - ultimaRuta > (d.intentosRutas < 8 ? 3000 : 20000)) {
    ultimaRuta = ahora;
    calcularRutas(m, d);
  }

  // Suelo de los focos: el resplandor late mientras arden y la mancha quemada crece desde que prenden.
  marcarAfectados(m, d, t);
  // El agua, el lodo y las partículas viven en la capa propia: hay que pedir el cuadro.
  m.triggerRepaint();
  // Cambiar la pintura de una capa obliga a MapLibre a rehacerla: basta con unas 8 veces por segundo.
  if (cuadros++ % 3) return;
  const { c, apaga } = estadoFuego(t);
  const desde = (dura: number): ExpressionSpecification => ["max", 0, ["min", 1, ["/", ["-", c, ["+", inicioFoco(0), ["*", ["get", "orden"], inicioFoco(1) - inicioFoco(0)]]], dura]]];
  const late = 0.34 + 0.12 * Math.sin(t * 2.2) + 0.06 * Math.sin(t * 5.3);
  m.setPaintProperty("brasas", "circle-opacity", ["*", late * apaga, desde(0.08)]);
  m.setPaintProperty("quemado", "circle-radius", metros(["*", 26, desde(0.3)]));
  m.setPaintProperty("quemado", "circle-opacity", 0.6 * apaga);
}
