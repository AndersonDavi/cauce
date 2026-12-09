// "Amenazas en acción" para la vista 3D. Sin física: animación vistosa sobre las zonas del sample.
// Los efectos son bajos y se apartan de los inmuebles, que siempre quedan por encima (cajas de 6 m o más).
// - Inundación: el agua sube primero en la franja de amenaza alta (junto al cauce) y luego en la media, y baja.
// - Deslizamiento: una masa de tierra se desliza fuera de la zona alta y vuelve a empezar.
// - Incendio: llamitas en three.js (ver llamas3d.ts) y un resplandor en el suelo que late, dentro de la zona alta.

import type { Map as MapaML } from "maplibre-gl";
import { capaLlamas } from "./llamas3d";
import type { FeatureCollection, Inmueble, Poligono, Posicion, Punto, ZonasGeoJSON } from "@cauce/contrato";

type Coleccion<P> = FeatureCollection<Poligono, P>;

function dentro([x, y]: Posicion, anillo: Posicion[]): boolean {
  let adentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i]!;
    const [xj, yj] = anillo[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}

/** Generador pseudoaleatorio con semilla: las llamas caen siempre en el mismo lugar. */
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface DatosAmenazas3d {
  agua: Coleccion<{ nivel: "alta" | "media" }>;
  tierra: Coleccion<{ id_zona: string }>;
  /** Centro de cada llama, para el resplandor en el suelo. */
  brasas: FeatureCollection<Punto, { fase: number }>;
}

/** Distancia mínima (m) entre una llama y un inmueble. */
const SEPARACION_LLAMAS = 16;

export function datosAmenazas3d(zonas: ZonasGeoJSON, inmuebles: Inmueble[]): DatosAmenazas3d {
  const agua: DatosAmenazas3d["agua"] = { type: "FeatureCollection", features: [] };
  const tierra: DatosAmenazas3d["tierra"] = { type: "FeatureCollection", features: [] };
  const brasas: DatosAmenazas3d["brasas"] = { type: "FeatureCollection", features: [] };
  const r = azar(7);

  for (const f of zonas.features) {
    const p = f.properties;
    if (p.elemento !== "zona" || f.geometry.type !== "Polygon") continue;
    const geom = f.geometry;
    if (p.tipo_amenaza === "inundacion") agua.features.push({ type: "Feature", geometry: geom, properties: { nivel: p.nivel_amenaza } });
    if (p.tipo_amenaza === "deslizamiento" && p.nivel_amenaza === "alta") tierra.features.push({ type: "Feature", geometry: geom, properties: { id_zona: p.id_zona } });
    if (p.tipo_amenaza === "incendio_forestal" && p.nivel_amenaza === "alta") {
      const anillo = geom.coordinates[0]!;
      const xs = anillo.map((c) => c[0]);
      const ys = anillo.map((c) => c[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      let puestas = 0;
      for (let intento = 0; intento < 900 && puestas < 60; intento++) {
        const c: Posicion = [x0 + r() * (x1 - x0), y0 + r() * (y1 - y0)];
        if (!dentro(c, anillo)) continue;
        const cerca = inmuebles.some((i) => {
          const dx = (i.longitud - c[0]) * 111_320 * Math.cos((c[1] * Math.PI) / 180);
          const dy = (i.latitud - c[1]) * 110_540;
          return dx * dx + dy * dy < SEPARACION_LLAMAS * SEPARACION_LLAMAS;
        });
        if (cerca) continue;
        puestas++;
        const fase = r() * Math.PI * 2;
        brasas.features.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { fase } });
      }
    }
  }
  return { agua, tierra, brasas };
}

export function montarAmenazas3d(m: MapaML, d: DatosAmenazas3d, antesDe?: string) {
  if (m.getSource("agua")) return;
  m.addSource("agua", { type: "geojson", data: d.agua as never });
  m.addSource("tierra", { type: "geojson", data: d.tierra as never });
  m.addSource("brasas", { type: "geojson", data: d.brasas as never });
  const oculto = { visibility: "none" as const };
  m.addLayer(
    { id: "agua-alta", type: "fill-extrusion", source: "agua", filter: ["==", ["get", "nivel"], "alta"], layout: oculto, paint: { "fill-extrusion-color": "#3d7fe6", "fill-extrusion-opacity": 0.5, "fill-extrusion-height": 0 } },
    antesDe,
  );
  m.addLayer(
    { id: "agua-media", type: "fill-extrusion", source: "agua", filter: ["==", ["get", "nivel"], "media"], layout: oculto, paint: { "fill-extrusion-color": "#5b8def", "fill-extrusion-opacity": 0.32, "fill-extrusion-height": 0 } },
    antesDe,
  );
  m.addLayer(
    { id: "tierra", type: "fill-extrusion", source: "tierra", layout: oculto, paint: { "fill-extrusion-color": "#8a5a24", "fill-extrusion-opacity": 0.75, "fill-extrusion-height": 1.5, "fill-extrusion-translate": [0, 0] } },
    antesDe,
  );
  // Resplandor del fuego en el suelo: círculos difusos que laten (el radio sigue el zoom para cubrir ~25 m).
  m.addLayer(
    {
      id: "brasas",
      type: "circle",
      source: "brasas",
      layout: oculto,
      paint: {
        "circle-color": "#ff7a1a",
        "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 13, 4, 17, 60],
        "circle-blur": 1,
        "circle-opacity": 0.35,
        "circle-pitch-alignment": "map",
      },
    },
    antesDe,
  );
  m.addLayer(capaLlamas("llamas", d.brasas), antesDe);
}

export const CAPAS_AMENAZAS_3D = ["agua-alta", "agua-media", "tierra", "brasas", "llamas"];

const suave = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/** Dibuja el instante `t` (segundos). Ciclo de 9 s para el agua y de 6 s para la tierra. */
export function cuadroAmenazas3d(m: MapaML, t: number) {
  if (!m.getLayer("agua-alta")) return;
  const ciclo = (t % 9) / 9;
  // Sube la alta (0-35 %), luego la media (25-55 %), se sostiene y baja (75-100 %).
  const baja = 1 - suave((ciclo - 0.75) / 0.25);
  m.setPaintProperty("agua-alta", "fill-extrusion-height", 1.6 * suave(ciclo / 0.35) * baja);
  m.setPaintProperty("agua-media", "fill-extrusion-height", 0.8 * suave((ciclo - 0.25) / 0.3) * baja);

  // La tierra aparece suave (0-15 %), se desliza y se desvanece (60-100 %): el reinicio ocurre ya invisible.
  const caida = (t % 6) / 6;
  m.setPaintProperty("tierra", "fill-extrusion-translate", [28 * suave(caida), 22 * suave(caida)]);
  m.setPaintProperty("tierra", "fill-extrusion-opacity", 0.8 * suave(caida / 0.15) * (1 - suave((caida - 0.6) / 0.4)));
  m.setPaintProperty("brasas", "circle-opacity", 0.28 + 0.12 * Math.sin(t * 2.2) + 0.06 * Math.sin(t * 5.3));
}
