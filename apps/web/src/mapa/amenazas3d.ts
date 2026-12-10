// "Simular amenazas" en la vista 3D. Animación ilustrativa, sin física, sobre las zonas del sample.
// - Inundación: llueve y el río se desborda desde el cauce, primero hasta el borde de la franja de amenaza alta y
//   luego hasta el de la media, y baja. El agua es una cinta pegada al terreno (three.js, con sombreador).
// - Deslizamiento: la ruta sigue la pendiente real del relieve. Se abre una grieta en lo alto y la tierra baja por
//   donde más cae el terreno, hasta que se aplana o llega al borde de la zona media, con rocas y polvo en su frente.
// - Incendio: el fuego pasa de foco en foco (llamas, chispas y humo) y deja el suelo quemado.
// Los inmuebles que alcanza cada amenaza cambian de color mientras dura.

import type { ExpressionSpecification, Map as MapaML } from "maplibre-gl";
import type { FeatureCollection, InmuebleMapa, Posicion, Punto, ZonasGeoJSON } from "@cauce/contrato";
import { BASE_RIO, ardor, enPantalla, estadoAgua, estadoDeslizamiento, estadoFuego, filtroEscena, inicioFoco, orillaAgua, reloj, semiancho, type Escena3d, type Ladera, type Rio } from "./estado3d";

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
  | { id: string; id_zona: string; tipo: "lodo"; laderas: number[]; lngLat: Posicion }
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
const DESPRENDIMIENTOS_POR_ZONA = 3;
/** Un inmueble a menos de estos metros de un foco encendido cuenta como alcanzado por el incendio. */
const RADIO_FUEGO = 70;

export function datosAmenazas3d(zonas: ZonasGeoJSON, inmuebles: InmuebleMapa[]): DatosAmenazas3d {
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
      // Con el relieve real cada desprendimiento es corto: la zona tiene varios, cada uno desde su propia cabecera.
      const laderas = Array.from({ length: DESPRENDIMIENTOS_POR_ZONA }, (_, turno) => escena.laderas.length + turno);
      for (const inm of deZona(p.id_zona)) expuestos.push({ id: inm.id_inmueble, id_zona: p.id_zona, tipo: "lodo", laderas, lngLat: [inm.longitud, inm.latitud] });
      for (const turno of laderas.keys()) escena.laderas.push({ id_zona: p.id_zona, centro, radio, radioMedia, turno, ruta: null, largo: 0, alturas: [] });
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
  montadas.set(m, { d, antesDe });
}

/** Lo que se montó en cada mapa, para agregar la capa de three.js cuando haga falta. */
const montadas = new WeakMap<MapaML, { d: DatosAmenazas3d; antesDe?: string }>();

/** Agrega (una vez) la capa de agua, lodo y fuego. Se llama al pasar a 3D con los efectos activos. */
export function activarEscena3d(m: MapaML) {
  const montada = montadas.get(m);
  if (montada && !m.getLayer("escena-3d")) ponerEscena3d(m, montada.d, montada.antesDe);
}

/** three.js solo se baja la primera vez que hace falta (vista 3D con efectos): pesa casi lo mismo que el resto de la página. */
let escena3d: Promise<typeof import("./escena3d")> | null = null;

/**
 * La capa de agua, lodo y fuego. Se agrega cuando llega three.js, así que puede quedar un instante sin ella: las demás
 * capas no la esperan. Entra visible solo si «quemado» lo está (la misma regla de la vista: 3D con efectos).
 */
function ponerEscena3d(m: MapaML, d: DatosAmenazas3d, antesDe?: string) {
  // Si la descarga falla (red mala), se vuelve a intentar la próxima vez que se pida.
  escena3d ??= import("./escena3d").catch((e: unknown) => {
    escena3d = null;
    throw e;
  });
  escena3d.then(({ capaEscena3d }) => {
    // La capa propia puede sobrevivir a un cambio de estilo: no se agrega dos veces. Si el estilo cambió mientras
    // llegaba three.js, el montaje del estilo nuevo la vuelve a pedir.
    if (m.getLayer("escena-3d") || !m.getLayer("quemado")) return;
    m.addLayer(capaEscena3d("escena-3d", d.escena), antesDe && m.getLayer(antesDe) ? antesDe : undefined);
    m.setLayoutProperty("escena-3d", "visibility", m.getLayoutProperty("quemado", "visibility") ?? "visible");
  }, () => undefined);
}

export const CAPAS_AMENAZAS_3D = ["quemado", "brasas", "escena-3d"];

const PASOS_MAXIMOS = 40;

/**
 * Ruta de un desprendimiento siguiendo el relieve: arranca en un punto alto de la zona alta que cae hacia adentro y
 * avanza paso a paso hacia donde el terreno queda más bajo, hasta el borde de la zona media. El relieve real de estas
 * zonas es suave y por pendiente sola el material se detendría a los 100 m: como la zona de amenaza del sample llega
 * hasta ese borde, la simulación (ilustrativa) lo recorre completo, pero con el rumbo y las curvas que da el relieve.
 * Devuelve false si el relieve aún no da una ruta.
 */
function trazarRuta(m: MapaML, l: Ladera) {
  const exagera = m.getTerrain()?.exaggeration ?? 1;
  const k = mEste(l.centro[1]);
  const h = (p: Posicion) => (m.queryTerrainElevation(p) ?? 0) / exagera;
  const mover = (p: Posicion, rumbo: number, d: number): Posicion => [p[0] + (Math.cos(rumbo) * d) / k, p[1] + (Math.sin(rumbo) * d) / M_LAT];
  const aCentro = (p: Posicion) => Math.hypot((p[0] - l.centro[0]) * k, (p[1] - l.centro[1]) * M_LAT);

  // Cabeceras posibles: puntos del borde y del interior de la zona alta desde los que el terreno cae hacia el centro.
  const candidatas = [0.9, 0.5].flatMap((anillo) =>
    Array.from({ length: anillo > 0.6 ? 16 : 8 }, (_, i) => {
      const rumbo = (i / (anillo > 0.6 ? 16 : 8)) * Math.PI * 2;
      const p = mover(l.centro, rumbo, l.radio * anillo);
      const alto = h(p);
      return { p, alto, cae: alto - h(mover(l.centro, rumbo, l.radio * (anillo - 0.35))), rumbo };
    }),
  );
  const altos = candidatas.map((c) => c.alto);
  if (Math.max(...altos) - Math.min(...altos) < 0.3) return false;
  // De la más alta a la más baja, separadas entre sí; a este desprendimiento le toca la de su turno.
  const elegidas: typeof candidatas = [];
  const porAltura = [...candidatas].sort((x, y) => y.alto - x.alto);
  // Primero las que caen hacia adentro; si no alcanzan para todos los turnos, las más altas que queden.
  for (const c of [...porAltura.filter((c) => c.cae > 0.3), ...porAltura]) {
    if (elegidas.every((e) => Math.hypot((e.p[0] - c.p[0]) * k, (e.p[1] - c.p[1]) * M_LAT) > l.radio * 0.55)) elegidas.push(c);
  }
  const cabecera = elegidas[l.turno];
  if (!cabecera) return false;

  const paso = Math.max(12, l.radio / 10);
  const puntos: Posicion[] = [cabecera.p];
  let [aqui, rumbo] = [cabecera.p, cabecera.rumbo + Math.PI];
  const deCabecera = (p: Posicion) => Math.hypot((p[0] - cabecera.p[0]) * k, (p[1] - cabecera.p[1]) * M_LAT);
  for (let i = 0; i < PASOS_MAXIMOS; i++) {
    // Abanico hacia adelante: el material no se devuelve.
    let mejor: { p: Posicion; alto: number; rumbo: number } | null = null;
    for (const giro of [-0.9, -0.45, 0, 0.45, 0.9]) {
      const p = mover(aqui, rumbo + giro, paso);
      // Cada paso se aleja de la cabecera: sin esto, en una hondonada la lengua se enrosca sobre sí misma.
      if (deCabecera(p) < deCabecera(aqui) + paso * 0.4) continue;
      const a = h(p);
      if (!mejor || a < mejor.alto) mejor = { p, alto: a, rumbo: rumbo + giro };
    }
    if (!mejor || aCentro(mejor.p) > l.radioMedia * 0.97) break;
    puntos.push(mejor.p);
    aqui = mejor.p;
    // El rumbo cambia de a poco: la lengua hace curvas, no esquinas.
    rumbo += (mejor.rumbo - rumbo) * 0.6;
  }
  if (puntos.length < 3) return false;
  // Suavizado (los extremos quedan donde están).
  let ruta = puntos;
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const antes = ruta;
    ruta = antes.map((p, i): Posicion => (i === 0 || i === antes.length - 1 ? p : [(antes[i - 1]![0] + 2 * p[0] + antes[i + 1]![0]) / 4, (antes[i - 1]![1] + 2 * p[1] + antes[i + 1]![1]) / 4]));
  }
  // Si casi no cambió respecto a la anterior, se deja la que hay (otro arreglo obliga a volver a trazar la cinta).
  const cerca = (a?: Posicion, b?: Posicion) => !!a && !!b && Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * M_LAT) < paso;
  if (l.ruta && cerca(l.ruta[0], ruta[0]) && cerca(l.ruta[l.ruta.length - 1], ruta[ruta.length - 1])) return true;
  l.ruta = ruta;
  l.largo = (ruta.length - 1) * paso;
  l.alturas = [];
  return true;
}

/**
 * Afina la ruta de una ladera por llamada (consultar el relieve es caro), empezando por las que están en pantalla.
 * Se repite un rato porque el relieve llega primero en teselas gruesas y luego en finas.
 */
function calcularRutas(m: MapaML, d: DatosAmenazas3d) {
  if (!m.getTerrain()) return;
  const vista = m.getBounds();
  const enVista = d.escena.laderas.filter((l) => vista.contains(l.centro));
  const candidatas = enVista.length ? enVista : d.escena.laderas;
  trazarRuta(m, candidatas[d.intentosRutas++ % candidatas.length]!);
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
    // Fuera de pantalla la marca se queda como estaba: nadie la ve y escribirla cuesta.
    if (enPantalla.zonas && !enPantalla.zonas.has(e.id_zona)) continue;
    let alcanzado = false;
    if (filtroEscena.zonas && !filtroEscena.zonas.has(e.id_zona)) {
      // zona filtrada: sin marca
    } else if (e.tipo === "agua") {
      alcanzado = e.d < orillaAgua(e.alta, e.media, agua.a, agua.b) - 2;
    } else if (e.tipo === "fuego") {
      alcanzado = ardor(e.orden, fuego.c) * fuego.apaga > 0.5;
    } else {
      for (const indice of e.laderas) {
        const l = d.escena.laderas[indice]!;
        if (alcanzado || !l.ruta || lodo.visible <= 0.5) continue;
        // Punto de la ruta más cercano al inmueble: su posición a lo largo (f) y lo que se aparta del eje.
        const ruta = l.ruta;
        const k = mEste(l.centro[1]);
        let [mejor, lejos] = [0, Infinity];
        ruta.forEach((p, i) => {
          const x = Math.hypot((e.lngLat[0] - p[0]) * k, (e.lngLat[1] - p[1]) * M_LAT);
          if (x < lejos) [mejor, lejos] = [i, x];
        });
        const f = mejor / (ruta.length - 1);
        alcanzado = f < lodo.avance && lejos < semiancho(l, f) * 0.85;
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
  if (ahora - ultimaRuta > (d.intentosRutas < 30 ? 700 : 6000)) {
    ultimaRuta = ahora;
    calcularRutas(m, d);
  }

  // Solo se trabaja en las zonas que tocan la pantalla.
  const v = m.getBounds();
  const [o, s, e, n] = [v.getWest(), v.getSouth(), v.getEast(), v.getNorth()];
  enPantalla.zonas = new Set(d.cajas.filter(({ caja }) => caja[0] < e && caja[2] > o && caja[1] < n && caja[3] > s).map((c) => c.id_zona));

  // Los inmuebles alcanzados cambian despacio: basta con mirarlos cuadro de por medio.
  if (cuadros % 2 === 0) marcarAfectados(m, d, t);
  // El agua, el lodo y las partículas viven en la capa propia: hay que pedir el cuadro.
  m.triggerRepaint();
  // Cambiar la pintura de una capa obliga a MapLibre a rehacerla (y a repintar el terreno que la lleva encima): unas
  // 8 veces por segundo, y solo si hay algún incendio a la vista.
  if (cuadros++ % 3 || !d.escena.focos.some((f) => enPantalla.zonas!.has(f.id_zona))) return;
  const { c, apaga } = estadoFuego(t);
  const desde = (dura: number): ExpressionSpecification => ["max", 0, ["min", 1, ["/", ["-", c, ["+", inicioFoco(0), ["*", ["get", "orden"], inicioFoco(1) - inicioFoco(0)]]], dura]]];
  const late = 0.34 + 0.12 * Math.sin(t * 2.2) + 0.06 * Math.sin(t * 5.3);
  m.setPaintProperty("brasas", "circle-opacity", ["*", late * apaga, desde(0.08)]);
  m.setPaintProperty("quemado", "circle-radius", metros(["*", 26, desde(0.3)]));
  m.setPaintProperty("quemado", "circle-opacity", 0.6 * apaga);
}
