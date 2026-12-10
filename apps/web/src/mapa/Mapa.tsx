// Mapa con MapLibre. Tres vistas: plano, 3D (relieve, cielo, edificios de OSM y cada inmueble extruido) y satélite.
// De lejos, el riesgo se ve como mapa de calor por bandas; de cerca, cada inmueble (en 3D, una caja con sus pisos,
// siempre por encima de los efectos de las amenazas). La amenaza se lee por el borde y la etiqueta de cada zona.
// Patrón de Paradero (MIT): las capas propias se montan de nuevo en cada "style.load" al cambiar de tema.
// Mapas base de OpenFreeMap (OSM, sin clave), relieve de Terrain Tiles (AWS Open Data) e imágenes de Esri.

import { useEffect, useMemo, useRef } from "react";
import type { PuntoAgenda } from "./agenda";
import maplibregl, { type ExpressionSpecification, type FilterSpecification, type GeoJSONSource, type LngLatBoundsLike, type Map as MapaML } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection, InmuebleMapa, NivelRiesgo, Punto as PuntoGeo, ResultadoInmueble, ZonasGeoJSON } from "@cauce/contrato";
import { COLOR_AMENAZA, COLOR_NIVEL } from "../ui";
import type { Tema } from "../estado/cauce";
import { centrosZonas, contornoSeleccion, etiquetasZonas, huellas, type SeleccionZona } from "./geometrias";
import { CAPAS_AMENAZAS_3D, activarEscena3d, cuadroAmenazas3d, datosAmenazas3d, hayAmenazasEnVista, limpiarAfectados, montarAmenazas3d, type DatosAmenazas3d } from "./amenazas3d";
import { apariencia, calidad, filtroEscena } from "./estado3d";

export type ModoMapa = "plano" | "3d" | "satelite";

const ESTILOS: Record<Tema, string> = {
  claro: "https://tiles.openfreemap.org/styles/positron",
  oscuro: "https://tiles.openfreemap.org/styles/dark",
};
const RELIEVE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const SATELITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

/** Zoom en el que el mapa de calor da paso a los inmuebles. */
const Z_CAMBIO = 13.6;
/** Desde este zoom se animan las amenazas en 3D: de más lejos no se distinguen y redibujar el 3D es caro. */
const ZOOM_EFECTOS = 12.5;

interface PropsPunto {
  id: string;
  nivel: NivelRiesgo;
  puntaje: number;
  visible: 0 | 1;
}

export interface MapaProps {
  zonas: ZonasGeoJSON;
  inmuebles: InmuebleMapa[];
  resultadoPorId: Map<string, ResultadoInmueble>;
  visibles: Set<string>;
  /** Zonas que pasan los filtros; null sin filtros. Las demás no se pintan (zonas, cauces, etiquetas, efectos). */
  zonasVisibles: Set<string> | null;
  seleccion: string | null;
  onSeleccion: (id: string | null) => void;
  tema: Tema;
  modo: ModoMapa;
  /** Zona, localidad y barrio elegidos: el mapa dibuja en rojo, a rayas, el contorno de lo que cubren. */
  seleccionZona: SeleccionZona;
  /** Zona a encuadrar (filtro de zona); null encuadra todo. */
  encuadre: string | null;
  /** Inmuebles a encuadrar de cerca (la intervención abierta en el plan); al quitarlos vuelve al encuadre. */
  enfoque?: Set<string> | null;
  /** Vista pública: solo zonas, sin inmuebles ni mapa de calor. */
  soloZonas: boolean;
  /** Vista pública: color de cada zona según su riesgo agregado (id_zona → color). Ningún punto de inmueble. */
  riesgoZona?: Record<string, string> | null;
  /** En 3D: agua que sube, tierra que se desliza y llamas. */
  animar: boolean;
  /** Qué capas se ven; los inmuebles siempre. */
  capas: CapasMapa;
  /** Visitas agendadas pendientes: las de hoy con su número en la ruta, unidas por una línea; las de otro día, sin número. */
  agenda?: PuntoAgenda[];
  /** Vista pública: el punto de «¿mi casa está en una zona de riesgo?». Pin que se arrastra; `volar` lleva el mapa a él. */
  lugar?: { lon: number; lat: number; volar?: boolean } | null;
  /** Vista pública: tocar el mapa, soltar el pin o el botón de ubicación del mapa ponen el punto ahí. */
  onLugar?: (lon: number, lat: number, origen: "mapa" | "gps") => void;
}

/** Pide al mapa de la vista pública poner el pin en el centro de lo que se ve (botón «Marcar en el mapa» del panel). */
export const EVENTO_PIN_CENTRO = "cauce:pin-centro";

/** Capas que se pueden ocultar. Relieve: color según la altura del terreno y sombras marcadas, para ver laderas. */
export interface CapasMapa {
  zonas: boolean;
  calor: boolean;
  cauces: boolean;
  nombres: boolean;
  relieve: boolean;
  /** Edificios del mapa base (en 3D, con volumen). */
  edificios: boolean;
  /** Visitas agendadas y la ruta de hoy. */
  agenda: boolean;
  /** Nombres de las calles del mapa base. */
  calles: boolean;
  /** Nombres de los barrios y lugares del mapa base (no los de la ciudad ni el departamento). */
  barrios: boolean;
  /** Las tarjetas de leyenda del mapa (riesgo, amenaza, altura). En el celular tapan buena parte del mapa. */
  leyendas: boolean;
}
export const TODAS_LAS_CAPAS: CapasMapa = { zonas: true, calor: true, cauces: true, nombres: true, relieve: true, edificios: true, agenda: true, calles: true, barrios: true, leyendas: true };
/** Al entrar: todo menos el relieve y los edificios, que tapan los inmuebles (se prenden desde "Capas"). */
export const CAPAS_POR_DEFECTO: CapasMapa = { ...TODAS_LAS_CAPAS, relieve: false };

/** Colores de la altura (m sobre el nivel del mar): de la orilla baja a los cerros del suroccidente. */
export const ALTURAS: { m: number; color: string }[] = [
  { m: 0, color: "#2b7a8c" },
  { m: 10, color: "#5fa56b" },
  { m: 30, color: "#b9c35b" },
  { m: 60, color: "#e2a84a" },
  { m: 100, color: "#c0652e" },
  { m: 150, color: "#7a3a22" },
];

const colorPorTipo = (): ExpressionSpecification => ["match", ["get", "tipo_amenaza"], "inundacion", COLOR_AMENAZA.inundacion, "deslizamiento", COLOR_AMENAZA.deslizamiento, COLOR_AMENAZA.incendio_forestal];
const colorPorNivel = (): ExpressionSpecification => ["match", ["get", "nivel"], "critico", COLOR_NIVEL.critico, "alto", COLOR_NIVEL.alto, "medio", COLOR_NIVEL.medio, COLOR_NIVEL.bajo];

/** La agenda como GeoJSON: un punto por visita y, si hay dos o más hoy, la línea de la ruta en orden. */
function agendaGeo(agenda: PuntoAgenda[] = []) {
  const ruta = agenda.filter((p) => p.orden !== null).sort((a, b) => a.orden! - b.orden!);
  return {
    type: "FeatureCollection",
    features: [
      ...(ruta.length > 1 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: ruta.map((p) => [p.lon, p.lat]) }, properties: { tipo: "ruta" } }] : []),
      ...agenda.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { tipo: "visita", id: p.id_inmueble, numero: p.orden ? String(p.orden) : "", hoy: p.orden !== null ? 1 : 0, atrasada: p.atrasada ? 1 : 0 },
      })),
    ],
  };
}

function puntos(inmuebles: InmuebleMapa[], resultados: Map<string, ResultadoInmueble>, visibles: Set<string>): FeatureCollection<PuntoGeo, PropsPunto> {
  return {
    type: "FeatureCollection",
    features: inmuebles.map<Feature<PuntoGeo, PropsPunto>>((i) => {
      const r = resultados.get(i.id_inmueble);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [i.longitud, i.latitud] },
        properties: { id: i.id_inmueble, nivel: r?.nivel ?? "bajo", puntaje: r?.puntaje ?? 0, visible: visibles.has(i.id_inmueble) ? 1 : 0 },
      };
    }),
  };
}

function limites(zonas: ZonasGeoJSON, id_zona: string | null): LngLatBoundsLike | null {
  let [oeste, sur, este, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of zonas.features) {
    if (id_zona && f.properties.id_zona !== id_zona) continue;
    const anillos = f.geometry.type === "Polygon" ? f.geometry.coordinates.flat() : f.geometry.type === "LineString" ? f.geometry.coordinates : [];
    for (const [lon, lat] of anillos) {
      oeste = Math.min(oeste, lon);
      este = Math.max(este, lon);
      sur = Math.min(sur, lat);
      norte = Math.max(norte, lat);
    }
  }
  return Number.isFinite(oeste) ? [oeste, sur, este, norte] : null;
}

type Contorno = ReturnType<typeof contornoSeleccion>;

/** Color del inmueble mientras lo alcanza una amenaza simulada: el tono de esa amenaza (azul agua, café lodo, naranja fuego). */
const COLOR_ALCANZADO = { agua: "#2F9BFF", lodo: "#8C7558", fuego: "#FF8A1E" };

/** Rojo fuerte que se lee igual sobre el mapa claro, el oscuro y el satélite. */
const COLOR_CONTORNO = "#E5202B";

interface Datos {
  puntos: ReturnType<typeof puntos>;
  huellas: ReturnType<typeof huellas>;
  etiquetas: ReturnType<typeof etiquetasZonas>;
}

/** Capas que se filtran por zona y su filtro original (se guarda la primera vez que se ve cada capa). */
const CAPAS_POR_ZONA = ["zona-media", "zona-alta", "zona-riesgo", "zona-riesgo-punto", "zona-borde", "cauce", "zona-etiqueta", "quemado", "brasas"];
const filtroOriginal = new Map<string, FilterSpecification | undefined>();

/** Borde del punto de riesgo: el fondo del mapa, para que se despegue de las calles. */
const fondoZona = (oscuro: boolean) => (oscuro ? "#09090b" : "#ffffff");

/** Color por zona para la vista pública; sin datos, transparente. */
function colorRiesgoZona(riesgo: Record<string, string> | null | undefined): ExpressionSpecification | string {
  const pares = Object.entries(riesgo ?? {});
  if (!pares.length) return "rgba(0,0,0,0)";
  return ["match", ["get", "id_zona"], ...pares.flat(), "rgba(0,0,0,0)"] as unknown as ExpressionSpecification;
}

function filtrarZonas(m: MapaML, zonas: Set<string> | null) {
  filtroEscena.zonas = zonas;
  for (const id of CAPAS_POR_ZONA) {
    if (!m.getLayer(id)) continue;
    if (!filtroOriginal.has(id)) filtroOriginal.set(id, m.getFilter(id) ?? undefined);
    const original = filtroOriginal.get(id);
    const porZona = ["in", ["get", "id_zona"], ["literal", [...(zonas ?? [])]]] as FilterSpecification;
    m.setFilter(id, zonas ? (original ? (["all", original, porZona] as FilterSpecification) : porZona) : (original ?? null));
  }
  m.triggerRepaint();
}

function montarCapas(m: MapaML, p: MapaProps, d: Datos, base: Map<string, string>, d3: DatosAmenazas3d, contorno: Contorno) {
  if (m.getSource("zonas")) return;
  const oscuro = p.tema === "oscuro";
  const fondo = oscuro ? "#09090B" : "#FFFFFF";

  // Capas del mapa base y su visibilidad original (para el satélite).
  base.clear();
  if (oscuro) aclararBaseOscura(m);
  for (const l of m.getStyle().layers) base.set(l.id, (l.layout?.visibility as string | undefined) ?? "visible");
  const primeraBase = m.getStyle().layers[1]?.id;
  const antesDeEdificios = m.getLayer("building") ? "building" : undefined;

  m.addSource("satelite", { type: "raster", tiles: [SATELITE], tileSize: 256, maxzoom: 19, attribution: "Imágenes © Esri, Maxar, Earthstar Geographics" });
  m.addLayer({ id: "satelite", type: "raster", source: "satelite", layout: { visibility: "none" } }, primeraBase);
  // Relieve: en celular las teselas se piden como de 512 px (una de un zoom menos cubre lo de cuatro): la cuarta parte
  // de descargas, que con poca señal eran lo que más tardaba, y un relieve algo más suave que en la pantalla no se nota.
  const tamRelieve = matchMedia("(pointer: coarse)").matches ? 512 : 256;
  m.addSource("relieve", { type: "raster-dem", tiles: [RELIEVE], encoding: "terrarium", tileSize: tamRelieve, maxzoom: 14, attribution: "Relieve: Terrain Tiles (AWS Open Data)" });
  m.addSource("relieve-terreno", { type: "raster-dem", tiles: [RELIEVE], encoding: "terrarium", tileSize: tamRelieve, maxzoom: 14 });
  m.addLayer(
    { id: "sombras", type: "hillshade", source: "relieve", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": oscuro ? "#000000" : "#5a5550", "hillshade-highlight-color": oscuro ? "#3a4256" : "#ffffff", "hillshade-accent-color": oscuro ? "#000000" : "#8a847d" } },
    antesDeEdificios,
  );
  // Altura del terreno en color, debajo de las sombras (se enciende con "Relieve").
  m.addLayer(
    {
      id: "altura",
      type: "color-relief",
      source: "relieve",
      layout: { visibility: "none" },
      paint: { "color-relief-opacity": 0.55, "color-relief-color": ["interpolate", ["linear"], ["elevation"], ...ALTURAS.flatMap((a) => [a.m, a.color])] as ExpressionSpecification },
    },
    "sombras",
  );
  if (m.getSource("openmaptiles")) {
    m.addLayer({
      id: "edificios-3d",
      type: "fill-extrusion",
      source: "openmaptiles",
      "source-layer": "building",
      minzoom: 14,
      filter: ["!", ["has", "hide_3d"]],
      layout: { visibility: "none" },
      paint: {
        "fill-extrusion-color": oscuro ? "#4a5163" : "#dcd8d2",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.85,
      },
    });
  }

  m.addSource("zonas", { type: "geojson", data: p.zonas as never });
  m.addSource("huellas", { type: "geojson", data: d.huellas as never, promoteId: "id" });
  m.addSource("inmuebles", { type: "geojson", data: d.puntos as never, promoteId: "id" });
  m.addSource("etiquetas", { type: "geojson", data: d.etiquetas as never });
  m.addSource("centros", { type: "geojson", data: centrosZonas(p.zonas) as never });
  m.addSource("contorno", { type: "geojson", data: contorno as never });

  // Zonas: relleno tenue y borde en el color de su amenaza (así se distingue el tipo de lejos).
  const zona = ["==", ["get", "elemento"], "zona"] as ExpressionSpecification;
  m.addLayer({ id: "zona-media", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "media"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.1 : 0.08 } });
  m.addLayer({ id: "zona-alta", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "alta"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.2 : 0.16 } });
  // Vista pública: el polígono de cada zona en el color de su riesgo agregado (en vez del mapa de calor por inmueble).
  m.addLayer({ id: "zona-riesgo", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "media"]], paint: { "fill-color": colorRiesgoZona(p.riesgoZona), "fill-opacity": oscuro ? 0.62 : 0.55 } });
  m.addLayer({ id: "zona-borde", type: "line", source: "zonas", filter: zona, layout: { "line-join": "round" }, paint: { "line-color": colorPorTipo(), "line-width": ["match", ["get", "nivel_amenaza"], "alta", 2.2, 1.2], "line-opacity": 0.95, "line-dasharray": ["match", ["get", "nivel_amenaza"], "alta", ["literal", [1]], ["literal", [2, 2]]] } });
  m.addLayer({ id: "cauce", type: "line", source: "zonas", filter: ["==", ["get", "elemento"], "cauce"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#5b8def", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2, 16, 6] } });
  // Un punto del color del riesgo en el centro de cada zona, encima del cauce: en las franjas de inundación el cauce
  // tapa casi todo el relleno.
  m.addLayer({ id: "zona-riesgo-punto", type: "circle", source: "centros", paint: { "circle-color": colorRiesgoZona(p.riesgoZona), "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 6, 15, 9], "circle-stroke-color": fondoZona(oscuro), "circle-stroke-width": 2 } });

  // Lejos: mapa de calor con bandas nítidas (como curvas de nivel) en los colores de riesgo.
  // El radio crece con el zoom en base 2 para cubrir siempre el mismo terreno.
  const banda = (desde: number, color: string): (number | string)[] => [desde - 0.012, color, desde + 0.012, color];
  m.addLayer({
    id: "calor",
    type: "heatmap",
    source: "inmuebles",
    maxzoom: Z_CAMBIO + 0.8,
    paint: {
      "heatmap-weight": ["*", ["get", "visible"], ["interpolate", ["linear"], ["get", "puntaje"], 0, 0, 20, 0.18, 35, 0.5, 50, 1, 80, 1.6]],
      "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 10, 5, 13, 34, 15, 130],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 10, 0.55, 15, 0.3],
      "heatmap-color": [
        "interpolate",
        ["linear"],
        ["heatmap-density"],
        0,
        "rgba(0,0,0,0)",
        0.05,
        "rgba(0,0,0,0)",
        ...banda(0.07, COLOR_NIVEL.bajo + "99"),
        ...banda(0.26, COLOR_NIVEL.medio + "CC"),
        ...banda(0.48, COLOR_NIVEL.alto + "E6"),
        ...banda(0.72, COLOR_NIVEL.critico),
        1,
        COLOR_NIVEL.critico,
      ] as unknown as ExpressionSpecification,
      "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO - 0.6, 0.9, Z_CAMBIO + 0.6, 0],
    },
  });

  // Contorno de la selección (zona, localidad o barrio): rojo, a rayas y sobre el terreno. Va sobre el calor y los
  // rellenos de zona y debajo de los inmuebles. Como las demás capas, se vuelve a montar en cada "style.load".
  m.addLayer({
    id: "contorno-seleccion",
    type: "line",
    source: "contorno",
    layout: { "line-join": "round" },
    paint: { "line-color": COLOR_CONTORNO, "line-width": 2.5, "line-opacity": 1, "line-dasharray": [2, 1.5] },
  });

  // Inmuebles (cerca): puntos con borde; en 3D, cajas con sus pisos.
  m.addLayer({
    id: "inmuebles",
    type: "circle",
    source: "inmuebles",
    minzoom: Z_CAMBIO - 0.6,
    layout: { "circle-sort-key": ["get", "puntaje"] },
    paint: {
      "circle-color": colorPorNivel(),
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 13.5, ["match", ["get", "nivel"], "critico", 4, 3], 17, ["match", ["get", "nivel"], "critico", 10, 8]],
      "circle-stroke-color": fondo,
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 13.5, 0.8, 17, 2],
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO - 0.6, 0, Z_CAMBIO + 0.2, ["case", ["==", ["get", "visible"], 1], 1, 0.12]],
      "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO - 0.6, 0, Z_CAMBIO + 0.2, ["case", ["==", ["get", "visible"], 1], 1, 0]],
    },
  });
  m.addLayer({
    id: "inmuebles-3d",
    type: "fill-extrusion",
    source: "huellas",
    minzoom: Z_CAMBIO - 0.4,
    layout: { visibility: "none" },
    filter: ["==", ["get", "visible"], 1],
    // Con "Simular amenazas", el inmueble que alcanza el agua, el lodo o el fuego toma el color de esa amenaza.
    paint: { "fill-extrusion-color": ["match", ["coalesce", ["feature-state", "afectado"], ""], "agua", COLOR_ALCANZADO.agua, "lodo", COLOR_ALCANZADO.lodo, "fuego", COLOR_ALCANZADO.fuego, colorPorNivel()], "fill-extrusion-height": ["get", "alto"], "fill-extrusion-base": 0, "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO - 0.4, 0, Z_CAMBIO + 0.4, 1] },
  });
  // Los efectos se dibujan antes que los inmuebles: los inmuebles quedan siempre por encima.
  montarAmenazas3d(m, d3, "inmuebles-3d");
  m.addLayer({
    id: "inmueble-foco",
    type: "circle",
    source: "inmuebles",
    filter: ["==", ["get", "id"], p.seleccion ?? ""],
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 10, 17, 20], "circle-color": "transparent", "circle-stroke-color": oscuro ? "#FAFAFA" : "#09090B", "circle-stroke-width": 2.5, "circle-pitch-alignment": "map" },
  });

  // Etiqueta de cada zona: su nombre en el color de la amenaza.
  // Agenda de visitas: la ruta de hoy (línea punteada) y cada visita, encima de los inmuebles. Las de hoy llevan su
  // número en la ruta; las atrasadas, borde rojo; las de otro día, un punto más chico sin número.
  m.addSource("agenda", { type: "geojson", data: agendaGeo(p.agenda) as never });
  m.addLayer({ id: "agenda-ruta", type: "line", source: "agenda", filter: ["==", ["get", "tipo"], "ruta"], layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": oscuro ? "#ffffff" : "#09090b", "line-width": 2.5, "line-dasharray": [1.5, 1.5], "line-opacity": 0.85 } });
  m.addLayer({
    id: "agenda-punto",
    type: "circle",
    source: "agenda",
    filter: ["==", ["get", "tipo"], "visita"],
    paint: {
      // El zoom solo puede ir en el nivel superior: el tamaño de hoy u otro día va dentro de cada parada.
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, ["case", ["==", ["get", "hoy"], 1], 9, 5], 16, ["case", ["==", ["get", "hoy"], 1], 13, 8]],
      "circle-color": ["case", ["==", ["get", "hoy"], 1], oscuro ? "#ffffff" : "#09090b", "#a1a1aa"],
      "circle-stroke-color": ["case", ["==", ["get", "atrasada"], 1], "#e5484d", oscuro ? "#09090b" : "#ffffff"],
      "circle-stroke-width": ["case", ["==", ["get", "atrasada"], 1], 3, 2],
    },
  });
  m.addLayer({
    id: "agenda-numero",
    type: "symbol",
    source: "agenda",
    filter: ["all", ["==", ["get", "tipo"], "visita"], ["==", ["get", "hoy"], 1]],
    layout: { "text-field": ["get", "numero"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 16, 14], "text-allow-overlap": true, "text-ignore-placement": true },
    paint: { "text-color": oscuro ? "#09090b" : "#ffffff" },
  });
  agregarEtiquetas(m, fondo);
}

function agregarEtiquetas(m: MapaML, fondo: string) {
  const oscuro = fondo.toLowerCase() === "#09090b";
  // Nombres de los barrios del POT (apps/web/scripts/barrios-pot.mjs): el mapa base casi no los trae. Van debajo de
  // los nombres de las zonas, que ganan cuando chocan, y primero los barrios grandes.
  m.addSource("barrios-nombres", { type: "geojson", data: `${import.meta.env.BASE_URL}barrios.geojson` });
  m.addLayer({
    id: "barrio-etiqueta",
    type: "symbol",
    source: "barrios-nombres",
    minzoom: 12.5,
    layout: {
      "text-field": ["get", "nombre"],
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 12.5, 10, 16, 14],
      "text-letter-spacing": 0.01,
      "text-max-width": 8,
      "text-padding": 4,
      "symbol-sort-key": ["-", 0, ["get", "area"]],
    },
    paint: {
      "text-color": oscuro ? "#f4f6fa" : "#27272a",
      "text-halo-color": oscuro ? "#0b0f18" : "#ffffff",
      "text-halo-width": 1.4,
      "text-halo-blur": 0.4,
      "text-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 13, 0.95],
    },
  });
  m.addLayer({
    id: "zona-etiqueta",
    type: "symbol",
    source: "etiquetas",
    maxzoom: 15.5,
    layout: {
      "text-field": ["format", ["upcase", ["match", ["get", "tipo_amenaza"], "inundacion", "Inundación", "deslizamiento", "Deslizamiento", "Incendio"]], { "font-scale": 0.72 }, "\n", {}, ["get", "nombre"], {}],
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 15, 13],
      "text-letter-spacing": 0.02,
      "text-line-height": 1.15,
      "text-anchor": "bottom",
      "text-offset": [0, -0.5],
    },
    paint: { "text-color": colorPorTipo(), "text-halo-color": fondo, "text-halo-width": 2, "text-halo-blur": 0.5 },
  });
}

/** Último modo pedido por mapa, para que un relieve diferido no se active si ya se salió del 3D. */
const ultimoModoTres = new WeakMap<MapaML, boolean>();

/** Capa de nombres del mapa base: de calles, de barrios o ninguna de las dos. */
function nombreBase(l: { id: string; type: string; "source-layer"?: string; sourceLayer?: string }): "calles" | "barrios" | null {
  if (l.type !== "symbol") return null;
  const capa = l["source-layer"] ?? l.sourceLayer;
  if (capa === "transportation_name") return "calles";
  if (capa === "place" && !/city|state|country|continent|capital/.test(l.id)) return "barrios";
  return null;
}

/**
 * El mapa base oscuro es casi negro y no deja ver calles ni manzanas: se aclara a un azul pizarra, con las vías y las
 * construcciones un paso más claras que el suelo.
 */
function aclararBaseOscura(m: MapaML) {
  for (const l of m.getStyle().layers) {
    const capa = (l as { "source-layer"?: string })["source-layer"];
    if (l.type === "background") m.setPaintProperty(l.id, "background-color", "#1b202c");
    else if (l.type === "fill" && capa === "water") m.setPaintProperty(l.id, "fill-color", "#12304f");
    else if (l.type === "fill" && capa === "building") m.setPaintProperty(l.id, "fill-color", "#333a4b");
    else if (l.type === "fill" && (capa === "landuse" || capa === "landcover" || capa === "park")) m.setPaintProperty(l.id, "fill-color", "#1f2a2e");
    else if (l.type === "line" && capa === "transportation") m.setPaintProperty(l.id, "line-color", /casing|rail|tunnel/.test(l.id) ? "#3a4254" : "#6b7690");
    else if (l.type === "line" && capa === "waterway") m.setPaintProperty(l.id, "line-color", "#1d4a78");
    else if (nombreBase(l) === "barrios") {
      // Los barrios en blanco con un halo oscuro: se leen sobre el relieve y las vías sin competir con los inmuebles.
      m.setPaintProperty(l.id, "text-color", "#f4f6fa");
      m.setPaintProperty(l.id, "text-halo-color", "#0b0f18");
      m.setPaintProperty(l.id, "text-halo-width", 1.4);
      m.setPaintProperty(l.id, "text-halo-blur", 0.4);
    } else if (nombreBase(l) === "calles") {
      // Las calles un paso más claras que antes y con halo: se leen sin pesar tanto como los barrios.
      m.setPaintProperty(l.id, "text-color", "#d3d9e4");
      m.setPaintProperty(l.id, "text-halo-color", "#141925");
      m.setPaintProperty(l.id, "text-halo-width", 1.2);
    } else if (l.type === "symbol" && l.paint && "text-color" in l.paint) m.setPaintProperty(l.id, "text-color", "#aab3c5");
  }
}

function aplicarModo(m: MapaML, p: MapaProps, base: Map<string, string>, animar: boolean) {
  if (!m.getLayer("calor")) return;
  const tres = p.modo === "3d";
  const sat = p.modo === "satelite";
  const ver = (id: string, si: boolean) => m.getLayer(id) && m.setLayoutProperty(id, "visibility", si ? "visible" : "none");

  for (const [id, vis] of base) {
    const tipo = m.getLayer(id)?.type;
    let v = vis;
    if (sat && tipo !== "symbol") v = "none";
    if (id === "building" && (tres || !p.capas.edificios)) v = "none";
    const nombre = nombreBase(m.getLayer(id) as unknown as Parameters<typeof nombreBase>[0]);
    if (nombre && !p.capas[nombre]) v = "none";
    m.setLayoutProperty(id, "visibility", v);
  }
  ver("satelite", sat);
  ver("sombras", !sat || p.capas.relieve);
  ver("altura", p.capas.relieve);
  if (m.getLayer("sombras")) m.setPaintProperty("sombras", "hillshade-exaggeration", p.capas.relieve ? 0.85 : 0.35);
  // En la vista pública el relleno es el del riesgo de la zona; el tipo de amenaza queda en el borde.
  const porRiesgo = p.soloZonas && !!p.riesgoZona;
  for (const id of ["zona-media", "zona-alta"]) ver(id, p.capas.zonas && !porRiesgo);
  ver("zona-borde", p.capas.zonas);
  ver("zona-riesgo", porRiesgo && p.capas.zonas);
  ver("zona-riesgo-punto", porRiesgo && p.capas.zonas);
  ver("cauce", p.capas.cauces);
  ver("zona-etiqueta", p.capas.nombres);
  ver("barrio-etiqueta", p.capas.barrios);
  ver("edificios-3d", tres && p.capas.edificios);
  ver("calor", !p.soloZonas && p.capas.calor);
  ver("inmuebles", !tres && !p.soloZonas);
  ver("inmuebles-3d", tres && !p.soloZonas);
  ver("inmueble-foco", !p.soloZonas);
  for (const id of ["agenda-ruta", "agenda-punto", "agenda-numero"]) ver(id, !p.soloZonas && p.capas.agenda);
  for (const id of CAPAS_AMENAZAS_3D) ver(id, tres && p.animar);
  if (tres && p.animar) activarEscena3d(m);

  // El relieve se activa después del primer cuadro dibujado con el estilo nuevo: activarlo durante "style.load"
  // rompe el render de MapLibre. (No se espera a "idle": la animación de amenazas no deja que el mapa quede quieto.)
  const ponerRelieve = () => {
    if (m.getSource("relieve-terreno") && ultimoModoTres.get(m)) m.setTerrain({ source: "relieve-terreno", exaggeration: 2.2 });
  };
  ultimoModoTres.set(m, tres);
  if (!tres) m.setTerrain(null);
  else m.once("render", () => requestAnimationFrame(ponerRelieve));
  m.triggerRepaint();
  if (tres) {
    m.setSky({
      "sky-color": p.tema === "oscuro" ? "#111a33" : "#cfe1f2",
      "horizon-color": p.tema === "oscuro" ? "#2c3654" : "#f4efe8",
      "fog-color": p.tema === "oscuro" ? "#1a1f2e" : "#f5f3f1",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.5,
      "fog-ground-blend": 0.4,
    });
  }
  m.setMaxPitch(tres ? 78 : 60);
  // Celular en 3D: relieve, edificios y efectos a 1,5 píxeles por punto y no a 3 (la mitad del trabajo de la GPU, que
  // es lo que traba el mapa). En pantallas de más de 2 no se nota la diferencia; en ninguna se pasa de 2.
  const ratio = Math.min(devicePixelRatio || 1, tres && matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
  if (Math.abs(m.getPixelRatio() - ratio) > 0.01) m.setPixelRatio(ratio);
  if (tres) m.dragRotate.enable();
  else m.dragRotate.disable();
  const camara = tres ? { pitch: 58, bearing: -22 } : { pitch: 0, bearing: 0 };
  if (animar) m.easeTo({ ...camara, duration: 1100 });
  else m.jumpTo(camara);
}

/**
 * Cuántos píxeles del borde derecho del mapa tapa la ficha del inmueble (la que va a la derecha en escritorio). Con eso
 * el inmueble se centra en la parte que se ve y no detrás de la ficha. Cuando la ficha va a lo ancho (celular), 0.
 * Usa offsetLeft/offsetWidth y no getBoundingClientRect: la ficha entra con una animación que la escala.
 */
function tapadoPorFicha(contenedor: HTMLElement | null): number {
  const caja = contenedor?.closest<HTMLElement>(".mapa");
  const ficha = caja?.querySelector<HTMLElement>(".detalle");
  if (!caja || !ficha || ficha.offsetParent !== caja) return 0;
  const ancho = caja.clientWidth;
  if (ficha.offsetWidth > ancho * 0.8) return 0;
  return ancho - ficha.offsetLeft;
}

export function Mapa(props: MapaProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const capasBase = useRef(new Map<string, string>());
  const temaMontado = useRef(props.tema);
  apariencia.oscuro = props.tema === "oscuro";
  const ultimas = useRef(props);
  ultimas.current = props;

  const datos = useMemo<Datos>(
    () => ({
      puntos: puntos(props.inmuebles, props.resultadoPorId, props.visibles),
      huellas: huellas(props.inmuebles, props.resultadoPorId, props.visibles),
      etiquetas: etiquetasZonas(props.zonas),
    }),
    [props.inmuebles, props.resultadoPorId, props.visibles, props.zonas],
  );
  const ultimosDatos = useRef(datos);
  ultimosDatos.current = datos;
  const amenazas3d = useMemo(() => datosAmenazas3d(props.zonas, props.inmuebles), [props.zonas, props.inmuebles]);
  const ultimasAmenazas = useRef(amenazas3d);
  /** Ya se acercó la cámara a una amenaza desde que se activaron los efectos 3D (ver el bucle de amenazas). */
  const acercado = useRef(false);
  /** Ya pasó el evento "load" del mapa. */
  const cargado = useRef(false);
  ultimasAmenazas.current = amenazas3d;
  const contorno = useMemo(
    () => contornoSeleccion(props.zonas, props.seleccionZona, props.zonasVisibles),
    [props.zonas, props.seleccionZona, props.zonasVisibles],
  );
  const ultimoContorno = useRef(contorno);
  ultimoContorno.current = contorno;

  // Crear una sola vez.
  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILOS[props.tema],
      center: [-74.81, 10.98],
      zoom: 11.5,
      maxPitch: 78,
      attributionControl: false,
      dragRotate: false,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    // Créditos arriba, bajo el zoom: abajo a la derecha quedaban detrás del botón del asistente.
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
    // Créditos plegados en el botón "i": MapLibre los abre al cargar y tapan las leyendas en mapas angostos.
    // MapLibre los vuelve a abrir cuando llegan las atribuciones de las fuentes: se pliegan al cargar y al quedar quieto.
    const plegarCreditos = () => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    m.once("load", () => (cargado.current = true));
    m.once("load", plegarCreditos);
    m.once("idle", plegarCreditos);
    m.on("style.load", () => {
      montarCapas(m, ultimas.current, ultimosDatos.current, capasBase.current, ultimasAmenazas.current, ultimoContorno.current);
      aplicarModo(m, ultimas.current, capasBase.current, false);
      filtrarZonas(m, ultimas.current.zonasVisibles);
    });
    m.once("load", () => {
      const b = limites(ultimas.current.zonas, null);
      if (b) m.fitBounds(b, { padding: 48, duration: 0, pitch: ultimas.current.modo === "3d" ? 58 : 0 });
    });
    const elegir = (e: maplibregl.MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id && ultimas.current.visibles.has(id)) ultimas.current.onSeleccion(id);
    };
    m.on("click", "inmuebles", elegir);
    // Tocar una visita agendada abre la ficha de su inmueble.
    m.on("click", "agenda-punto", (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id) ultimas.current.onSeleccion(id);
    });
    // Vista pública: tocar el mapa pone ahí el pin de «mi casa»; el botón de ubicación pide permiso y lo pone donde está.
    m.on("click", (e) => {
      if (ultimas.current.soloZonas && ultimas.current.onLugar) ultimas.current.onLugar(e.lngLat.lng, e.lngLat.lat, "mapa");
    });
    if (props.soloZonas && props.onLugar) {
      const gps = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 12_000 }, trackUserLocation: false, showAccuracyCircle: true });
      m.addControl(gps, "top-right");
      gps.on("geolocate", (p: GeolocationPosition) => ultimas.current.onLugar?.(p.coords.longitude, p.coords.latitude, "gps"));
    }
    // Celular: la ficha es una hoja sobre el mapa; tocar el mapa fuera de un inmueble o una visita la cierra.
    m.on("click", (e) => {
      if (!ultimas.current.seleccion || !matchMedia("(max-width: 900px)").matches) return;
      const capas = ["inmuebles", "inmuebles-3d", "agenda-punto"].filter((id) => m.getLayer(id));
      if (!m.queryRenderedFeatures(e.point, { layers: capas }).length) ultimas.current.onSeleccion(null);
    });
    m.on("mouseenter", "agenda-punto", () => (m.getCanvas().style.cursor = "pointer"));
    m.on("mouseleave", "agenda-punto", () => (m.getCanvas().style.cursor = ""));
    m.on("click", "inmuebles-3d", elegir);
    for (const capa of ["inmuebles", "inmuebles-3d"]) {
      m.on("mouseenter", capa, () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", capa, () => (m.getCanvas().style.cursor = ""));
    }
    // El panel se pliega: el mapa cambia de tamaño sin que cambie la ventana. Redimensionar deja el lienzo en blanco
    // hasta el siguiente cuadro (parpadea mientras el panel se anima): se vuelve a pintar en el mismo cuadro.
    const ro = new ResizeObserver(() => {
      m.resize();
      if (m.isStyleLoaded()) m.redraw();
    });
    ro.observe(contenedor.current);
    mapa.current = m;
    // Solo en desarrollo: acceso desde la consola para depurar la cámara y las capas.
    if (import.meta.env.DEV) Object.assign(window, { __mapa: m, __amenazas3d: () => ultimasAmenazas.current });
    return () => {
      ro.disconnect();
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tema: otro mapa base; las capas vuelven en "style.load".
  useEffect(() => {
    const m = mapa.current;
    if (!m || temaMontado.current === props.tema) return;
    temaMontado.current = props.tema;
    // Con el relieve activo, cambiar de estilo deja al terreno sin su fuente y rompe el render.
    m.setTerrain(null);
    m.setStyle(ESTILOS[props.tema]);
  }, [props.tema]);

  // Vista: plano, 3D o satélite.
  useEffect(() => {
    const m = mapa.current;
    if (m) aplicarModo(m, props, capasBase.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.modo, props.soloZonas, props.animar, props.capas]);

  // Agenda: los puntos y la ruta cambian sin volver a montar las capas.
  useEffect(() => {
    const fuente = mapa.current?.getSource("agenda") as maplibregl.GeoJSONSource | undefined;
    fuente?.setData(agendaGeo(props.agenda) as never);
  }, [props.agenda]);

  // Vista pública: color de cada zona según su riesgo agregado.
  useEffect(() => {
    const m = mapa.current;
    if (m?.getLayer("zona-riesgo")) m.setPaintProperty("zona-riesgo", "fill-color", colorRiesgoZona(props.riesgoZona));
    if (m?.getLayer("zona-riesgo-punto")) m.setPaintProperty("zona-riesgo-punto", "circle-color", colorRiesgoZona(props.riesgoZona));
    if (m) aplicarModo(m, props, capasBase.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.riesgoZona]);

  // Simular amenazas: bucle solo en 3D, activado y con la cámara cerca (de lejos no se ven).
  useEffect(() => {
    const m = mapa.current;
    if (!m || props.modo !== "3d" || !props.animar) {
      acercado.current = false;
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const quieto = () => cuadroAmenazas3d(m, amenazas3d, 3.2);
      quieto();
      m.once("idle", quieto);
      return;
    }
    // Los efectos se ven desde ZOOM_EFECTOS. Si la vista está más lejos (en el celular el mapa abre en zoom ~10), se
    // acerca a la zona de amenaza más próxima al centro: si no, al activarlos no pasaba nada en pantalla. Solo al
    // activarlos, no cuando cambian los datos con el mapa ya en uso.
    const acercar = () => {
      if (acercado.current) return;
      acercado.current = true;
      if (m.getZoom() >= ZOOM_EFECTOS) return;
      const c = m.getCenter();
      const cajas = amenazas3d.cajas.filter(({ id_zona }) => !filtroEscena.zonas || filtroEscena.zonas.has(id_zona));
      const centro = (k: [number, number, number, number]) => [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2] as [number, number];
      const cerca = cajas.map(({ caja }) => centro(caja)).sort((a, b) => Math.hypot(a[0] - c.lng, a[1] - c.lat) - Math.hypot(b[0] - c.lng, b[1] - c.lat))[0];
      if (cerca) m.easeTo({ center: cerca, zoom: ZOOM_EFECTOS + 0.8, pitch: 58, bearing: m.getBearing() || -22, duration: 1400 });
    };
    // `loaded()` da falso mientras bajan teselas aunque el mapa ya haya cargado: se lleva la cuenta aparte.
    if (cargado.current) acercar();
    else m.once("load", acercar);
    const soltarAcercar = () => m.off("load", acercar);
    let cuadro = 0;
    let previo = 0;
    const inicio = performance.now();
    // Calidad: la mitad de partículas en celular o equipos modestos; si aun así el mapa va lento, se baja otro escalón.
    const celular = matchMedia("(pointer: coarse)").matches;
    calidad.factor = celular || (navigator.hardwareConcurrency ?? 8) <= 4 ? 0.5 : 1;
    // Cuadro de los efectos: ~30 por segundo; ~22 en celular, donde cada cuadro redibuja relieve y edificios.
    const paso = celular ? 45 : 30;
    let [anterior, lentos, medidos] = [0, 0, 0];
    const bucle = (ahora: number) => {
      if (anterior && !document.hidden) {
        medidos++;
        if (ahora - anterior > 50) lentos++;
        if (medidos >= 120) {
          if (lentos > 60 && calidad.factor > 0.25) calidad.factor /= 2;
          [lentos, medidos] = [0, 0];
        }
      }
      anterior = ahora;
      // También mientras se arrastra. Sin zonas de amenaza en pantalla no se anima: así el mapa
      // no se redibuja sin necesidad (lo caro es redibujar el 3D, no actualizar los efectos).
      if (ahora - previo >= paso && m.getZoom() >= ZOOM_EFECTOS && hayAmenazasEnVista(m, amenazas3d, filtroEscena.zonas)) {
        previo = ahora;
        cuadroAmenazas3d(m, amenazas3d, (ahora - inicio) / 1000);
      }
      cuadro = requestAnimationFrame(bucle);
    };
    cuadro = requestAnimationFrame(bucle);
    return () => {
      soltarAcercar();
      cancelAnimationFrame(cuadro);
      // Si el mapa ya se desmontó no queda nada que limpiar.
      if (mapa.current === m) limpiarAfectados(m, amenazas3d);
      else amenazas3d.afectados.clear();
    };
  }, [props.modo, props.animar, amenazas3d]);

  // Zonas filtradas.
  useEffect(() => {
    const m = mapa.current;
    if (m?.getLayer("zona-media")) filtrarZonas(m, props.zonasVisibles);
  }, [props.zonasVisibles]);

  // Contorno de la selección.
  useEffect(() => {
    (mapa.current?.getSource("contorno") as GeoJSONSource | undefined)?.setData(contorno as never);
  }, [contorno]);

  // Datos: niveles y filtros.
  useEffect(() => {
    const m = mapa.current;
    (m?.getSource("inmuebles") as GeoJSONSource | undefined)?.setData(datos.puntos as never);
    (m?.getSource("huellas") as GeoJSONSource | undefined)?.setData(datos.huellas as never);
  }, [datos]);

  // Selección: anillo y vuelo suave.
  useEffect(() => {
    const m = mapa.current;
    if (!m?.getLayer("inmueble-foco")) return;
    m.setFilter("inmueble-foco", ["==", ["get", "id"], props.seleccion ?? ""]);
    const inm = props.inmuebles.find((i) => i.id_inmueble === props.seleccion);
    if (inm) m.easeTo({ center: [inm.longitud, inm.latitud], zoom: Math.max(m.getZoom(), 16), duration: 800, offset: [-tapadoPorFicha(contenedor.current) / 2, 0] });
  }, [props.seleccion, props.inmuebles]);

  // Vista pública: el pin de «mi casa». Se arrastra; al soltarlo, el punto pasa a donde quedó.
  const pin = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const m = mapa.current;
    const l = props.lugar;
    if (!m) return;
    if (!l) {
      pin.current?.remove();
      pin.current = null;
      return;
    }
    if (!pin.current) {
      const el = document.createElement("div");
      el.className = "mapa__pin";
      el.append(document.createElement("span"));
      el.title = "Tu casa: arrástralo para ajustarlo";
      el.setAttribute("aria-label", "Tu casa en el mapa");
      pin.current = new maplibregl.Marker({ element: el, draggable: true, anchor: "bottom" }).setLngLat([l.lon, l.lat]).addTo(m);
      pin.current.on("dragend", () => {
        const p = pin.current!.getLngLat();
        ultimas.current.onLugar?.(p.lng, p.lat, "mapa");
      });
    } else pin.current.setLngLat([l.lon, l.lat]);
    // Si el mapa aún no carga, su encuadre inicial taparía el vuelo: se vuela después.
    const volar = () => m.easeTo({ center: [l.lon, l.lat], zoom: Math.max(m.getZoom(), 15.5), duration: 900 });
    if (l.volar) {
      if (cargado.current) volar();
      else m.once("load", volar);
    }
  }, [props.lugar]);
  useEffect(() => {
    const centro = () => {
      const c = mapa.current?.getCenter();
      if (c) ultimas.current.onLugar?.(c.lng, c.lat, "mapa");
    };
    addEventListener(EVENTO_PIN_CENTRO, centro);
    return () => removeEventListener(EVENTO_PIN_CENTRO, centro);
  }, []);

  // Vista pública o filtro de zona: encuadrar.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const b = limites(props.zonas, props.encuadre);
    if (b) m.fitBounds(b, { padding: 48, duration: 800, maxZoom: 15.5, pitch: m.getPitch(), bearing: m.getBearing() });
  }, [props.encuadre, props.zonas]);

  // Intervención del plan: se acerca a sus inmuebles; al cerrarla, vuelve al encuadre de la zona o de todo.
  const habiaEnfoque = useRef(false);
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const enfoque = props.enfoque;
    if (!enfoque?.size) {
      if (!habiaEnfoque.current) return;
      habiaEnfoque.current = false;
      const b = limites(ultimas.current.zonas, ultimas.current.encuadre);
      if (b) m.fitBounds(b, { padding: 48, duration: 800, maxZoom: 15.5, pitch: m.getPitch(), bearing: m.getBearing() });
      return;
    }
    habiaEnfoque.current = true;
    let [oeste, sur, este, norte] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of ultimas.current.inmuebles) {
      if (!enfoque.has(i.id_inmueble)) continue;
      oeste = Math.min(oeste, i.longitud);
      este = Math.max(este, i.longitud);
      sur = Math.min(sur, i.latitud);
      norte = Math.max(norte, i.latitud);
    }
    if (!Number.isFinite(oeste)) return;
    // Hasta un zoom en el que ya se ven los puntos de los inmuebles (no el mapa de calor).
    m.fitBounds([oeste, sur, este, norte], { padding: 80, duration: 800, maxZoom: 16.5, pitch: m.getPitch(), bearing: m.getBearing() });
  }, [props.enfoque]);

  return <div ref={contenedor} style={{ position: "absolute", inset: 0 }} />;
}
