// Mapa con MapLibre. Tres vistas: plano, 3D (relieve, cielo, edificios de OSM y cada inmueble extruido) y satélite.
// De lejos, el riesgo se ve como mapa de calor por bandas (en 3D, columnas hexagonales con la altura del riesgo
// acumulado); de cerca, cada inmueble. La amenaza se lee por el borde y la etiqueta de cada zona.
// Patrón de Paradero (MIT): las capas propias se montan de nuevo en cada "style.load" al cambiar de tema.
// Mapas base de OpenFreeMap (OSM, sin clave), relieve de Terrain Tiles (AWS Open Data) e imágenes de Esri.

import { useEffect, useMemo, useRef } from "react";
import maplibregl, { type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike, type Map as MapaML } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection, Inmueble, NivelRiesgo, ParametrosModelo, Punto as PuntoGeo, ResultadoInmueble, ZonasGeoJSON } from "@cauce/contrato";
import { nivelDe } from "@cauce/motor";
import { COLOR_AMENAZA, COLOR_NIVEL, imagenesAmenaza } from "../ui";
import type { Tema } from "../estado/cauce";
import { etiquetasZonas, hexagonos, huellas } from "./hexagonos";

export type ModoMapa = "plano" | "3d" | "satelite";

const ESTILOS: Record<Tema, string> = {
  claro: "https://tiles.openfreemap.org/styles/positron",
  oscuro: "https://tiles.openfreemap.org/styles/dark",
};
const RELIEVE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const SATELITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

/** Insignias de amenaza rasterizadas una sola vez; se registran de nuevo en cada cambio de estilo. */
let iconos: ReturnType<typeof imagenesAmenaza> | null = null;

/** Zoom en el que los hexágonos dan paso a los inmuebles. */
const Z_CAMBIO = 14.3;

interface PropsPunto {
  id: string;
  nivel: NivelRiesgo;
  puntaje: number;
  visible: 0 | 1;
}

export interface MapaProps {
  zonas: ZonasGeoJSON;
  inmuebles: Inmueble[];
  resultadoPorId: Map<string, ResultadoInmueble>;
  visibles: Set<string>;
  cortes: ParametrosModelo["cortes"];
  seleccion: string | null;
  onSeleccion: (id: string | null) => void;
  tema: Tema;
  modo: ModoMapa;
  /** Zona a encuadrar (filtro de zona); null encuadra todo. */
  encuadre: string | null;
  /** Vista pública: solo zonas, sin inmuebles ni hexágonos. */
  soloZonas: boolean;
}

const colorPorTipo = (): ExpressionSpecification => ["match", ["get", "tipo_amenaza"], "inundacion", COLOR_AMENAZA.inundacion, "deslizamiento", COLOR_AMENAZA.deslizamiento, COLOR_AMENAZA.incendio_forestal];
const colorPorNivel = (): ExpressionSpecification => ["match", ["get", "nivel"], "critico", COLOR_NIVEL.critico, "alto", COLOR_NIVEL.alto, "medio", COLOR_NIVEL.medio, COLOR_NIVEL.bajo];

function puntos(inmuebles: Inmueble[], resultados: Map<string, ResultadoInmueble>, visibles: Set<string>): FeatureCollection<PuntoGeo, PropsPunto> {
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

interface Datos {
  puntos: ReturnType<typeof puntos>;
  hexagonos: ReturnType<typeof hexagonos>;
  huellas: ReturnType<typeof huellas>;
  etiquetas: ReturnType<typeof etiquetasZonas>;
}

function montarCapas(m: MapaML, p: MapaProps, d: Datos, base: Map<string, string>) {
  if (m.getSource("zonas")) return;
  const oscuro = p.tema === "oscuro";
  const fondo = oscuro ? "#09090B" : "#FFFFFF";

  // Capas del mapa base y su visibilidad original (para el satélite).
  base.clear();
  for (const l of m.getStyle().layers) base.set(l.id, (l.layout?.visibility as string | undefined) ?? "visible");
  const primeraBase = m.getStyle().layers[1]?.id;
  const antesDeEdificios = m.getLayer("building") ? "building" : undefined;

  m.addSource("satelite", { type: "raster", tiles: [SATELITE], tileSize: 256, maxzoom: 19, attribution: "Imágenes © Esri, Maxar, Earthstar Geographics" });
  m.addLayer({ id: "satelite", type: "raster", source: "satelite", layout: { visibility: "none" } }, primeraBase);
  m.addSource("relieve", { type: "raster-dem", tiles: [RELIEVE], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: "Relieve: Terrain Tiles (AWS Open Data)" });
  m.addSource("relieve-terreno", { type: "raster-dem", tiles: [RELIEVE], encoding: "terrarium", tileSize: 256, maxzoom: 14 });
  m.addLayer(
    { id: "sombras", type: "hillshade", source: "relieve", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": oscuro ? "#000000" : "#5a5550", "hillshade-highlight-color": oscuro ? "#2a2a2e" : "#ffffff", "hillshade-accent-color": oscuro ? "#000000" : "#8a847d" } },
    antesDeEdificios,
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
        "fill-extrusion-color": oscuro ? "#26262b" : "#dcd8d2",
        "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
        "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
        "fill-extrusion-opacity": 0.85,
      },
    });
  }

  m.addSource("zonas", { type: "geojson", data: p.zonas as never });
  m.addSource("hexagonos", { type: "geojson", data: d.hexagonos as never, promoteId: "id" });
  m.addSource("huellas", { type: "geojson", data: d.huellas as never, promoteId: "id" });
  m.addSource("inmuebles", { type: "geojson", data: d.puntos as never, promoteId: "id" });
  m.addSource("etiquetas", { type: "geojson", data: d.etiquetas as never });

  // Zonas: relleno tenue y borde en el color de su amenaza (así se distingue el tipo de lejos).
  const zona = ["==", ["get", "elemento"], "zona"] as ExpressionSpecification;
  m.addLayer({ id: "zona-media", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "media"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.1 : 0.08 } });
  m.addLayer({ id: "zona-alta", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "alta"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.2 : 0.16 } });
  m.addLayer({ id: "zona-borde", type: "line", source: "zonas", filter: zona, layout: { "line-join": "round" }, paint: { "line-color": colorPorTipo(), "line-width": ["match", ["get", "nivel_amenaza"], "alta", 2.2, 1.2], "line-opacity": 0.95, "line-dasharray": ["match", ["get", "nivel_amenaza"], "alta", ["literal", [1]], ["literal", [2, 2]]] } });
  m.addLayer({ id: "cauce", type: "line", source: "zonas", filter: ["==", ["get", "elemento"], "cauce"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#5b8def", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2, 16, 6] } });

  // Lejos, en plano y satélite: mapa de calor con bandas nítidas (como curvas de nivel) en los colores de riesgo.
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

  // Lejos, en 3D: columnas hexagonales (altura = riesgo acumulado).
  m.addLayer({
    id: "hex-3d",
    type: "fill-extrusion",
    source: "hexagonos",
    maxzoom: Z_CAMBIO + 1,
    layout: { visibility: "none" },
    paint: {
      "fill-extrusion-color": colorPorNivel(),
      "fill-extrusion-height": ["+", 25, ["*", 1.6, ["get", "suma"]]],
      "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO, 0.9, Z_CAMBIO + 0.9, 0],
      "fill-extrusion-vertical-gradient": true,
    },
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
    minzoom: Z_CAMBIO,
    layout: { visibility: "none" },
    filter: ["==", ["get", "visible"], 1],
    paint: { "fill-extrusion-color": colorPorNivel(), "fill-extrusion-height": ["get", "alto"], "fill-extrusion-base": 0, "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], Z_CAMBIO, 0, Z_CAMBIO + 0.8, 0.95] },
  });
  m.addLayer({
    id: "inmueble-foco",
    type: "circle",
    source: "inmuebles",
    filter: ["==", ["get", "id"], p.seleccion ?? ""],
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 10, 17, 20], "circle-color": "transparent", "circle-stroke-color": oscuro ? "#FAFAFA" : "#09090B", "circle-stroke-width": 2.5, "circle-pitch-alignment": "map" },
  });

  // Etiqueta de cada zona: insignia de su amenaza y nombre en su color. Se agrega cuando las insignias están listas.
  iconos ??= imagenesAmenaza();
  void iconos.then((imgs) => {
    if (!m.getSource("etiquetas") || m.getLayer("zona-etiqueta")) return;
    for (const { nombre, imagen } of imgs) if (!m.hasImage(nombre)) m.addImage(nombre, imagen, { pixelRatio: 2 });
    agregarEtiquetas(m, fondo);
  });
}

function agregarEtiquetas(m: MapaML, fondo: string) {
  m.addLayer({
    id: "zona-etiqueta",
    type: "symbol",
    source: "etiquetas",
    maxzoom: 15.5,
    layout: {
      "text-field": ["format", ["upcase", ["match", ["get", "tipo_amenaza"], "inundacion", "Inundación", "deslizamiento", "Deslizamiento", "Incendio"]], { "font-scale": 0.72 }, "\n", {}, ["get", "nombre"], {}],
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 15, 15],
      "text-letter-spacing": 0.02,
      "text-line-height": 1.15,
      "text-anchor": "top",
      "text-offset": [0, 1.25],
      "text-optional": true,
      "icon-image": ["concat", "amenaza-", ["get", "tipo_amenaza"]],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.75, 15, 1],
      "icon-allow-overlap": true,
    },
    paint: { "text-color": colorPorTipo(), "text-halo-color": fondo, "text-halo-width": 2, "text-halo-blur": 0.5 },
  });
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
    if (id === "building" && tres) v = "none";
    m.setLayoutProperty(id, "visibility", v);
  }
  ver("satelite", sat);
  ver("sombras", !sat);
  ver("edificios-3d", tres);
  ver("calor", !tres && !p.soloZonas);
  ver("hex-3d", tres && !p.soloZonas);
  ver("inmuebles", !tres && !p.soloZonas);
  ver("inmuebles-3d", tres && !p.soloZonas);
  ver("inmueble-foco", !p.soloZonas);

  m.setTerrain(tres ? { source: "relieve-terreno", exaggeration: 2.2 } : null);
  if (tres) {
    m.setSky({
      "sky-color": p.tema === "oscuro" ? "#0b0b10" : "#cfe1f2",
      "horizon-color": p.tema === "oscuro" ? "#1b1b22" : "#f4efe8",
      "fog-color": p.tema === "oscuro" ? "#09090b" : "#f5f3f1",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.5,
      "fog-ground-blend": 0.4,
    });
  }
  m.setMaxPitch(tres ? 78 : 60);
  if (tres) m.dragRotate.enable();
  else m.dragRotate.disable();
  const camara = tres ? { pitch: 58, bearing: -22 } : { pitch: 0, bearing: 0 };
  if (animar) m.easeTo({ ...camara, duration: 1100 });
  else m.jumpTo(camara);
}

export function Mapa(props: MapaProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const capasBase = useRef(new Map<string, string>());
  const ultimas = useRef(props);
  ultimas.current = props;

  const datos = useMemo<Datos>(
    () => ({
      puntos: puntos(props.inmuebles, props.resultadoPorId, props.visibles),
      hexagonos: hexagonos(props.inmuebles, props.resultadoPorId, props.visibles, (x) => nivelDe(x, props.cortes)),
      huellas: huellas(props.inmuebles, props.resultadoPorId, props.visibles),
      etiquetas: etiquetasZonas(props.zonas),
    }),
    [props.inmuebles, props.resultadoPorId, props.visibles, props.cortes, props.zonas],
  );
  const ultimosDatos = useRef(datos);
  ultimosDatos.current = datos;

  // Crear una sola vez.
  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILOS[props.tema],
      center: [-74.81, 10.98],
      zoom: 11.5,
      maxPitch: 78,
      attributionControl: { compact: true },
      dragRotate: false,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.on("style.load", () => {
      montarCapas(m, ultimas.current, ultimosDatos.current, capasBase.current);
      aplicarModo(m, ultimas.current, capasBase.current, false);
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
    m.on("click", "inmuebles-3d", elegir);
    // Un clic en un hexágono acerca la cámara a sus inmuebles.
    const acercar = (e: maplibregl.MapLayerMouseEvent) => m.easeTo({ center: e.lngLat, zoom: Z_CAMBIO + 1.6, duration: 900 });
    m.on("click", "hex-3d", acercar);
    for (const capa of ["inmuebles", "inmuebles-3d", "hex-3d"]) {
      m.on("mouseenter", capa, () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", capa, () => (m.getCanvas().style.cursor = ""));
    }
    // El panel se pliega: el mapa cambia de tamaño sin que cambie la ventana.
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(contenedor.current);
    mapa.current = m;
    // Solo en desarrollo: acceso desde la consola para depurar la cámara y las capas.
    if (import.meta.env.DEV) (window as unknown as { __mapa?: MapaML }).__mapa = m;
    return () => {
      ro.disconnect();
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tema: otro mapa base; las capas vuelven en "style.load".
  useEffect(() => {
    mapa.current?.setStyle(ESTILOS[props.tema]);
  }, [props.tema]);

  // Vista: plano, 3D o satélite.
  useEffect(() => {
    const m = mapa.current;
    if (m) aplicarModo(m, props, capasBase.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.modo, props.soloZonas]);

  // Datos: niveles, filtros y cortes.
  useEffect(() => {
    const m = mapa.current;
    (m?.getSource("inmuebles") as GeoJSONSource | undefined)?.setData(datos.puntos as never);
    (m?.getSource("hexagonos") as GeoJSONSource | undefined)?.setData(datos.hexagonos as never);
    (m?.getSource("huellas") as GeoJSONSource | undefined)?.setData(datos.huellas as never);
  }, [datos]);

  // Selección: anillo y vuelo suave.
  useEffect(() => {
    const m = mapa.current;
    if (!m?.getLayer("inmueble-foco")) return;
    m.setFilter("inmueble-foco", ["==", ["get", "id"], props.seleccion ?? ""]);
    const inm = props.inmuebles.find((i) => i.id_inmueble === props.seleccion);
    if (inm) m.easeTo({ center: [inm.longitud, inm.latitud], zoom: Math.max(m.getZoom(), 16), duration: 800 });
  }, [props.seleccion, props.inmuebles]);

  // Vista pública o filtro de zona: encuadrar.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const b = limites(props.zonas, props.soloZonas ? null : props.encuadre);
    if (b) m.fitBounds(b, { padding: 48, duration: 800, maxZoom: 15.5, pitch: m.getPitch(), bearing: m.getBearing() });
  }, [props.encuadre, props.zonas, props.soloZonas]);

  return <div ref={contenedor} style={{ position: "absolute", inset: 0 }} />;
}
