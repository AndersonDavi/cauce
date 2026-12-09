// Mapa con MapLibre: zonas de amenaza (alta y media), cauces e inmuebles coloreados por nivel de riesgo.
// Patrón tomado de Paradero (MIT): las capas propias se vuelven a montar en cada "style.load" al cambiar de tema.

import { useEffect, useRef } from "react";
import maplibregl, { type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike, type Map as MapaML } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Feature, FeatureCollection, Inmueble, NivelRiesgo, Punto as PuntoGeo, ResultadoInmueble, ZonasGeoJSON } from "@cauce/contrato";
import { COLOR_AMENAZA, COLOR_NIVEL } from "../ui";
import type { Tema } from "../estado/cauce";

const ESTILOS: Record<Tema, string> = {
  claro: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  oscuro: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
};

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
  seleccion: string | null;
  onSeleccion: (id: string | null) => void;
  tema: Tema;
  /** Zona a encuadrar (filtro de zona); null encuadra todo. */
  encuadre: string | null;
  /** Vista pública: sin puntos de inmuebles. */
  soloZonas: boolean;
}

const colorPorTipo = (): ExpressionSpecification => [
  "match",
  ["get", "tipo_amenaza"],
  "inundacion",
  COLOR_AMENAZA.inundacion,
  "deslizamiento",
  COLOR_AMENAZA.deslizamiento,
  COLOR_AMENAZA.incendio_forestal,
];

const colorPorNivel = (): ExpressionSpecification => [
  "match",
  ["get", "nivel"],
  "critico",
  COLOR_NIVEL.critico,
  "alto",
  COLOR_NIVEL.alto,
  "medio",
  COLOR_NIVEL.medio,
  COLOR_NIVEL.bajo,
];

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

function montarCapas(m: MapaML, p: MapaProps, oscuro: boolean) {
  if (m.getSource("zonas")) return;
  const borde = oscuro ? "#09090B" : "#FFFFFF";
  m.addSource("zonas", { type: "geojson", data: p.zonas as never });
  m.addSource("inmuebles", { type: "geojson", data: puntos(p.inmuebles, p.resultadoPorId, p.visibles) as never, promoteId: "id" });

  const zona = ["==", ["get", "elemento"], "zona"] as ExpressionSpecification;
  m.addLayer({ id: "zona-media", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "media"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.14 : 0.1 } });
  m.addLayer({ id: "zona-alta", type: "fill", source: "zonas", filter: ["all", zona, ["==", ["get", "nivel_amenaza"], "alta"]], paint: { "fill-color": colorPorTipo(), "fill-opacity": oscuro ? 0.26 : 0.2 } });
  m.addLayer({ id: "zona-borde", type: "line", source: "zonas", filter: zona, paint: { "line-color": colorPorTipo(), "line-width": ["match", ["get", "nivel_amenaza"], "alta", 1.4, 0.8], "line-opacity": 0.7, "line-dasharray": ["match", ["get", "nivel_amenaza"], "alta", ["literal", [1]], ["literal", [3, 2]]] } });
  m.addLayer({ id: "cauce", type: "line", source: "zonas", filter: ["==", ["get", "elemento"], "cauce"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": COLOR_AMENAZA.inundacion, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 16, 5] } });

  // De lejos, una mancha de calor por riesgo (sin nube de puntos); de cerca, los puntos.
  m.addLayer({
    id: "calor",
    type: "heatmap",
    source: "inmuebles",
    maxzoom: 15,
    layout: { visibility: p.soloZonas ? "none" : "visible" },
    paint: {
      "heatmap-weight": ["*", ["get", "visible"], ["interpolate", ["linear"], ["get", "puntaje"], 0, 0, 20, 0.15, 35, 0.45, 50, 1, 100, 1.6]],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.3, 14, 0.8],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 11, 12, 14, 30],
      "heatmap-color": [
        "interpolate",
        ["linear"],
        ["heatmap-density"],
        0,
        "rgba(0,0,0,0)",
        0.15,
        COLOR_NIVEL.bajo + "99",
        0.4,
        COLOR_NIVEL.medio,
        0.7,
        COLOR_NIVEL.alto,
        1,
        COLOR_NIVEL.critico,
      ],
      "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.85, 14.5, 0],
    },
  });
  m.addLayer({
    id: "inmuebles",
    type: "circle",
    source: "inmuebles",
    layout: { "circle-sort-key": ["get", "puntaje"] },
    paint: {
      "circle-color": colorPorNivel(),
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, ["match", ["get", "nivel"], "critico", 3.5, 2.5], 15, ["match", ["get", "nivel"], "critico", 8, 6]],
      "circle-stroke-color": borde,
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0.5, 15, 1.5],
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 12.8, 0, 14, ["case", ["==", ["get", "visible"], 1], 1, 0.12]],
      "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 12.8, 0, 14, ["case", ["==", ["get", "visible"], 1], 1, 0]],
    },
  });
  m.setLayoutProperty("inmuebles", "visibility", p.soloZonas ? "none" : "visible");
  m.addLayer({
    id: "inmueble-foco",
    type: "circle",
    source: "inmuebles",
    filter: ["==", ["get", "id"], p.seleccion ?? ""],
    layout: { visibility: p.soloZonas ? "none" : "visible" },
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 9, 15, 16], "circle-color": "transparent", "circle-stroke-color": oscuro ? "#FAFAFA" : "#09090B", "circle-stroke-width": 2.5 },
  });
}

export function Mapa(props: MapaProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaML | null>(null);
  const ultimas = useRef(props);
  ultimas.current = props;

  // Crear una sola vez.
  useEffect(() => {
    if (!contenedor.current) return;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILOS[props.tema],
      center: [-74.81, 10.98],
      zoom: 11.5,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("style.load", () => montarCapas(m, ultimas.current, ultimas.current.tema === "oscuro"));
    m.once("load", () => {
      const b = limites(ultimas.current.zonas, null);
      if (b) m.fitBounds(b, { padding: 48, duration: 0 });
    });
    m.on("click", "inmuebles", (e) => {
      const id = e.features?.[0]?.properties?.id as string | undefined;
      if (id && ultimas.current.visibles.has(id)) ultimas.current.onSeleccion(id);
    });
    m.on("mouseenter", "inmuebles", () => (m.getCanvas().style.cursor = "pointer"));
    m.on("mouseleave", "inmuebles", () => (m.getCanvas().style.cursor = ""));
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tema: otro mapa base; las capas vuelven en "style.load".
  useEffect(() => {
    mapa.current?.setStyle(ESTILOS[props.tema]);
  }, [props.tema]);

  // Puntos: niveles y filtros.
  useEffect(() => {
    const fuente = mapa.current?.getSource("inmuebles") as GeoJSONSource | undefined;
    fuente?.setData(puntos(props.inmuebles, props.resultadoPorId, props.visibles) as never);
  }, [props.inmuebles, props.resultadoPorId, props.visibles]);

  // Selección: anillo y vuelo suave.
  useEffect(() => {
    const m = mapa.current;
    if (!m?.getLayer("inmueble-foco")) return;
    m.setFilter("inmueble-foco", ["==", ["get", "id"], props.seleccion ?? ""]);
    const inm = props.inmuebles.find((i) => i.id_inmueble === props.seleccion);
    if (inm) m.easeTo({ center: [inm.longitud, inm.latitud], zoom: Math.max(m.getZoom(), 15), duration: 700 });
  }, [props.seleccion, props.inmuebles]);

  // Vista pública: sin inmuebles.
  useEffect(() => {
    const m = mapa.current;
    for (const capa of ["calor", "inmuebles", "inmueble-foco"]) if (m?.getLayer(capa)) m.setLayoutProperty(capa, "visibility", props.soloZonas ? "none" : "visible");
    const b = props.soloZonas ? limites(props.zonas, null) : null;
    if (m && b) m.fitBounds(b, { padding: 48, duration: 700 });
  }, [props.soloZonas, props.zonas]);

  // Filtro de zona: encuadrar.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    const b = limites(props.zonas, props.encuadre);
    if (b) m.fitBounds(b, { padding: 48, duration: 700, maxZoom: 15.5 });
  }, [props.encuadre, props.zonas]);

  return <div ref={contenedor} style={{ position: "absolute", inset: 0 }} />;
}
