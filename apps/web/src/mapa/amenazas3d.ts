// "Simular amenazas" en la vista 3D. Animación ilustrativa, sin física, sobre las zonas del sample.
// - Inundación: el río se desborda desde el cauce, primero hasta la franja de amenaza alta y luego la media, y baja.
//   Es una línea pegada al terreno (no una extrusión): sigue el relieve y los edificios quedan por encima.
// - Deslizamiento: con el relieve se busca hacia dónde baja la ladera. Un abanico de lodo pegado al suelo arranca
//   en lo alto de la zona alta, se abre al bajar y se detiene en el borde de la zona media (la zona ya incluye hasta
//   dónde llega el material). Unas rocas (three.js) ruedan en su frente.
// - Incendio: focos de varias llamas (three.js) con un resplandor en el suelo que late.

import type { ExpressionSpecification, GeoJSONSource, Map as MapaML } from "maplibre-gl";
import type { FeatureCollection, Inmueble, Linea, Poligono, Posicion, Punto, ZonasGeoJSON } from "@cauce/contrato";
import { capaEscena3d, estadoDeslizamiento, reloj, semiancho, suave, type Escena3d, type Ladera } from "./escena3d";

const M_LAT = 110_540;
const mEste = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Distancia (m) de un punto a una polilínea, en coordenadas locales. */
function distanciaALinea(p: Posicion, linea: Posicion[]) {
  const k = mEste(p[1]);
  let min = Infinity;
  for (let i = 0; i < linea.length - 1; i++) {
    const [ax, ay] = [(linea[i]![0] - p[0]) * k, (linea[i]![1] - p[1]) * M_LAT];
    const [bx, by] = [(linea[i + 1]![0] - p[0]) * k, (linea[i + 1]![1] - p[1]) * M_LAT];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    min = Math.min(min, Math.hypot(ax + dx * t, ay + dy * t));
  }
  return min;
}

/** Generador pseudoaleatorio con semilla: los focos caen siempre en el mismo lugar. */
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Ancho base del río y lo que gana al llenar la franja alta y luego la media (m, de orilla a orilla). */
type PropsRio = { id_zona: string; base: number; alta: number; media: number };

export interface DatosAmenazas3d {
  rios: FeatureCollection<Linea, PropsRio>;
  brasas: FeatureCollection<Punto, { id_zona: string; fase: number }>;
  escena: Escena3d;
  /** Intentos de calcular las rutas de las laderas (se espera a que llegue el relieve). */
  intentosRutas: number;
  /** Caja [oeste, sur, este, norte] de cada zona: sin ninguna en pantalla no se anima nada. */
  cajas: { id_zona: string; caja: [number, number, number, number] }[];
}

const FOCOS_POR_ZONA = 14;

export function datosAmenazas3d(zonas: ZonasGeoJSON, inmuebles: Inmueble[]): DatosAmenazas3d {
  const rios: DatosAmenazas3d["rios"] = { type: "FeatureCollection", features: [] };
  const brasas: DatosAmenazas3d["brasas"] = { type: "FeatureCollection", features: [] };
  const escena: Escena3d = { focos: [], laderas: [] };
  const r = azar(7);
  const poligono = (id: string, nivel: string) => {
    const f = zonas.features.find((z) => z.properties.id_zona === id && z.properties.elemento === "zona" && z.properties.nivel_amenaza === nivel);
    return f?.geometry.type === "Polygon" ? f.geometry.coordinates[0]! : null;
  };

  for (const f of zonas.features) {
    const p = f.properties;
    // Río: el ancho de cada franja es la distancia más lejana del borde de su polígono al cauce.
    if (p.elemento === "cauce" && f.geometry.type === "LineString") {
      const linea = f.geometry.coordinates;
      const ancho = (anillo: Posicion[] | null) => (anillo ? 2 * Math.max(...anillo.map((v) => distanciaALinea(v, linea))) : 0);
      const base = 10;
      const alta = Math.max(base, ancho(poligono(p.id_zona, "alta")));
      const media = Math.max(alta, ancho(poligono(p.id_zona, "media")));
      rios.features.push({ type: "Feature", geometry: f.geometry, properties: { id_zona: p.id_zona, base, alta: alta - base, media: media - alta } });
    }
    if (p.elemento !== "zona" || p.nivel_amenaza !== "alta" || f.geometry.type !== "Polygon") continue;
    const anillo = f.geometry.coordinates[0]!;
    const centro: Posicion = [anillo.reduce((s, v) => s + v[0], 0) / anillo.length, anillo.reduce((s, v) => s + v[1], 0) / anillo.length];
    const k = mEste(centro[1]);
    const radio = anillo.reduce((s, v) => s + Math.hypot((v[0] - centro[0]) * k, (v[1] - centro[1]) * M_LAT), 0) / anillo.length;

    if (p.tipo_amenaza === "deslizamiento") {
      const media = poligono(p.id_zona, "media");
      const radioMedia = media ? media.reduce((s, v) => s + Math.hypot((v[0] - centro[0]) * k, (v[1] - centro[1]) * M_LAT), 0) / media.length : radio * 1.6;
      escena.laderas.push({ id_zona: p.id_zona, centro, radio, radioMedia, ruta: null, alturas: [] });
    }

    // Focos de fuego: pocos, separados entre sí y lejos de los inmuebles.
    if (p.tipo_amenaza === "incendio_forestal") {
      const puestos: Posicion[] = [];
      for (let intento = 0; intento < 1500 && puestos.length < FOCOS_POR_ZONA; intento++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * radio * 0.85;
        const c: Posicion = [centro[0] + (Math.cos(a) * d) / k, centro[1] + (Math.sin(a) * d) / M_LAT];
        const lejos = (q: Posicion, min: number) => Math.hypot((q[0] - c[0]) * k, (q[1] - c[1]) * M_LAT) >= min;
        if (!puestos.every((q) => lejos(q, radio * 0.28))) continue;
        if (!inmuebles.every((i) => lejos([i.longitud, i.latitud], 15))) continue;
        puestos.push(c);
        const fase = r() * Math.PI * 2;
        escena.focos.push({ id_zona: p.id_zona, lngLat: c, fase });
        brasas.features.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { id_zona: p.id_zona, fase } });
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
  return { rios, brasas, escena, intentosRutas: 0, cajas };
}

/** Ancho en metros → ancho en píxeles que sigue al zoom (teselas de 512 px; latitud de Barranquilla). */
function metros(expr: ExpressionSpecification | number): ExpressionSpecification {
  const mpp = (z: number) => (78_271.517 * Math.cos((11 * Math.PI) / 180)) / 2 ** z;
  return ["interpolate", ["exponential", 2], ["zoom"], 10, ["/", expr, mpp(10)], 22, ["/", expr, mpp(22)]] as ExpressionSpecification;
}

export function montarAmenazas3d(m: MapaML, d: DatosAmenazas3d, antesDe?: string) {
  if (m.getSource("rios")) return;
  m.addSource("rios", { type: "geojson", data: d.rios as never });
  m.addSource("lodo", { type: "geojson", data: tramosLodo(d.escena.laderas) as never });
  m.addSource("brasas", { type: "geojson", data: d.brasas as never });
  const oculto = { visibility: "none" as const, "line-cap": "round" as const, "line-join": "round" as const };
  m.addLayer(
    {
      id: "agua",
      type: "line",
      source: "rios",
      layout: oculto,
      paint: { "line-color": "#3d7fe6", "line-opacity": 0.55, "line-width": metros(["get", "base"]), "line-blur": 4 },
    },
    antesDe,
  );
  m.addLayer(
    {
      id: "lodo",
      type: "fill",
      source: "lodo",
      layout: { visibility: "none" },
      // Sin antialias: con él se ven rayitas entre tramos.
      paint: { "fill-color": "#9a6232", "fill-opacity": 0, "fill-antialias": false },
    },
    antesDe,
  );
  m.addLayer(
    {
      id: "brasas",
      type: "circle",
      source: "brasas",
      layout: { visibility: "none" },
      paint: { "circle-color": "#ff7a1a", "circle-radius": metros(30), "circle-blur": 1, "circle-opacity": 0.4, "circle-pitch-alignment": "map" },
    },
    antesDe,
  );
  // La capa propia puede sobrevivir a un cambio de estilo: no se agrega dos veces.
  if (!m.getLayer("escena-3d")) m.addLayer(capaEscena3d("escena-3d", d.escena), antesDe);
}

export const CAPAS_AMENAZAS_3D = ["agua", "lodo", "brasas", "escena-3d"];

/** Punto de la ruta en la fracción f (0-1). */
function puntoEn(ruta: Posicion[], f: number): Posicion {
  const x = Math.min(0.9999, Math.max(0, f)) * (ruta.length - 1);
  const i = Math.floor(x);
  const k = x - i;
  return [ruta[i]![0] + (ruta[i + 1]![0] - ruta[i]![0]) * k, ruta[i]![1] + (ruta[i + 1]![1] - ruta[i]![1]) * k];
}

/** Abanico de lodo entre las fracciones a y b de la ruta: polígono con el ancho de `semiancho`. */
function abanico(l: Ladera, a: number, b: number): Poligono {
  const ruta = l.ruta!;
  const k = mEste(l.centro[1]);
  const inicio = ruta[0]!;
  const final = ruta[ruta.length - 1]!;
  const [dx, dy] = [(final[0] - inicio[0]) * k, (final[1] - inicio[1]) * M_LAT];
  const largo = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / largo, dx / largo];
  const izquierda: Posicion[] = [];
  const derecha: Posicion[] = [];
  for (let i = 0; i <= 10; i++) {
    const f = a + ((b - a) * i) / 10;
    const p = puntoEn(ruta, f);
    const w = semiancho(l, f);
    izquierda.push([p[0] + (nx * w) / k, p[1] + (ny * w) / M_LAT]);
    derecha.push([p[0] - (nx * w) / k, p[1] - (ny * w) / M_LAT]);
  }
  const anillo = [...izquierda, ...derecha.reverse()];
  return { type: "Polygon", coordinates: [[...anillo, anillo[0]!]] };
}

/** Tramos en que se corta cada abanico: el avance los "enciende" con la pintura, sin generar geometría por cuadro. */
const TRAMOS_LODO = 40;

/** Abanico de cada ladera cortado en tramos; `desde` es la fracción de la ruta donde empieza cada uno. */
function tramosLodo(laderas: Ladera[]): FeatureCollection<Poligono, { id_zona: string; desde: number }> {
  const features: FeatureCollection<Poligono, { id_zona: string; desde: number }>["features"] = [];
  for (const l of laderas) {
    if (!l.ruta) continue;
    for (let i = 0; i < TRAMOS_LODO; i++) {
      const desde = i / TRAMOS_LODO;
      features.push({ type: "Feature", geometry: abanico(l, desde, (i + 1) / TRAMOS_LODO), properties: { id_zona: l.id_zona, desde } });
    }
  }
  return { type: "FeatureCollection", features };
}

/**
 * Ruta de cada ladera: del punto más alto al más bajo de su borde, y un poco más allá (el lodo se sale de la zona).
 * Se recalcula cada pocos segundos: el relieve llega primero en teselas gruesas y luego en finas, y con las gruesas
 * lo alto y lo bajo pueden salir al revés. Si la ladera es plana, baja hacia el sur.
 */
function calcularRutas(m: MapaML, d: DatosAmenazas3d) {
  if (!m.getTerrain()) return;
  d.intentosRutas++;
  let cambio = false;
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
    l.ruta = Array.from({ length: 12 }, (_, i) => [desde[0] + ((fin[0] - desde[0]) * i) / 11, desde[1] + ((fin[1] - desde[1]) * i) / 11] as Posicion);
    l.alturas = [];
    cambio = true;
  }
  if (cambio) (m.getSource("lodo") as GeoJSONSource | undefined)?.setData(tramosLodo(d.escena.laderas) as never);
}

const CICLO_AGUA = 10;
let ultimaRuta = 0;

/** ¿Hay alguna zona de amenaza (de las que pasan los filtros) en pantalla? Si no, no vale la pena animar. */
export function hayAmenazasEnVista(m: MapaML, d: DatosAmenazas3d, zonas: Set<string> | null) {
  const v = m.getBounds();
  const [o, s, e, n] = [v.getWest(), v.getSouth(), v.getEast(), v.getNorth()];
  return d.cajas.some(({ id_zona, caja }) => (!zonas || zonas.has(id_zona)) && caja[0] < e && caja[2] > o && caja[1] < n && caja[3] > s);
}

/** Dibuja el instante `t` (segundos). */
export function cuadroAmenazas3d(m: MapaML, d: DatosAmenazas3d, t: number) {
  if (!m.getLayer("agua")) return;
  reloj.t = t;
  const ahora = performance.now();
  if (ahora - ultimaRuta > 3000) {
    ultimaRuta = ahora;
    calcularRutas(m, d);
  }

  // Agua: llena la franja alta (0-35 %), luego la media (35-60 %), se sostiene y baja (80-100 %).
  const c = (t % CICLO_AGUA) / CICLO_AGUA;
  const baja = 1 - suave((c - 0.8) / 0.2);
  const a = suave(c / 0.35) * baja;
  const b = suave((c - 0.35) / 0.25) * baja;
  m.setPaintProperty("agua", "line-width", metros(["+", ["get", "base"], ["*", ["get", "alta"], a], ["*", ["get", "media"], b]]));

  // Lodo: avanza cuesta abajo con el frente claro y se desvanece antes de volver a empezar.
  const { avance, visible } = estadoDeslizamiento(t);
  m.setPaintProperty("lodo", "fill-opacity", ["case", ["<", ["get", "desde"], avance], 0.85 * visible, 0]);
  m.setPaintProperty("lodo", "fill-color", ["case", [">=", ["get", "desde"], avance - 0.05], "#e8b878", "#9a6232"]);
  m.setPaintProperty("brasas", "circle-opacity", 0.32 + 0.12 * Math.sin(t * 2.2) + 0.06 * Math.sin(t * 5.3));
}
