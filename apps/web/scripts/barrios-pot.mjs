#!/usr/bin/env node
/**
 * Un punto con el nombre de cada barrio de Barranquilla, para rotular el mapa. Sale de «Barrios de Barranquilla según
 * POT» (datos.gov.co, qui6-qeux, Alcaldía de Barranquilla, CC BY-SA 4.0): el mapa base de OpenStreetMap casi no trae
 * nombres de barrio en la ciudad.
 *
 *   curl -L -o pot.geojson "https://www.datos.gov.co/api/geospatial/qui6-qeux?method=export&format=GeoJSON"
 *   node apps/web/scripts/barrios-pot.mjs pot.geojson apps/web/public/barrios.geojson
 *
 * El POT escribe en mayúsculas y sin tildes («LAS GRANJAS»); aquí pasa a «Las Granjas», como en Paradero (MIT).
 * El punto es el lugar del polígono más lejos de sus bordes (muestreo en rejilla), para que el nombre caiga adentro
 * aunque el barrio sea alargado o tenga forma de L.
 */
import { readFileSync, writeFileSync } from "node:fs";

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error("Uso: node apps/web/scripts/barrios-pot.mjs <pot.geojson> <salida.geojson>");
  process.exit(1);
}

const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e"]);
const titulo = (s) =>
  s
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && MENORES.has(w) ? w : w.replace(/^\p{L}/u, (c) => c.toUpperCase())))
    .join(" ")
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii)\b/g, (r) => r.toUpperCase());

/** Metros por grado alrededor de Barranquilla. */
const MX = Math.cos((10.97 * Math.PI) / 180) * 111_320;
const MY = 110_540;

function dentro([x, y], anillo) {
  let si = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si;
  }
  return si;
}
function distBorde([x, y], anillo) {
  let min = Infinity;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const ax = anillo[j][0] * MX, ay = anillo[j][1] * MY, bx = anillo[i][0] * MX, by = anillo[i][1] * MY;
    const px = x * MX, py = y * MY;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    min = Math.min(min, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return min;
}
const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

/** El polígono más grande del barrio y, dentro de él, el punto más lejos de los bordes. */
function puntoEtiqueta(geom) {
  const poligonos = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const anillo = poligonos.map((p) => p[0]).sort((a, b) => area(b) - area(a))[0];
  const xs = anillo.map((p) => p[0]), ys = anillo.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let mejor = null, lejos = -1;
  const N = 24;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const p = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
      if (!dentro(p, anillo)) continue;
      const d = distBorde(p, anillo);
      if (d > lejos) (lejos = d), (mejor = p);
    }
  return { punto: mejor ?? [(x0 + x1) / 2, (y0 + y1) / 2], areaM2: area(anillo) * MX * MY };
}

const pot = JSON.parse(readFileSync(entrada, "utf8")).features;
const vistos = new Set();
const features = [];
for (const f of pot) {
  const nombre = titulo(String(f.properties.nombre ?? ""));
  if (!nombre || !f.geometry || vistos.has(nombre)) continue;
  vistos.add(nombre);
  const { punto, areaM2 } = puntoEtiqueta(f.geometry);
  features.push({
    type: "Feature",
    // area: para que el mapa muestre primero los barrios grandes cuando no caben todos los nombres.
    properties: { nombre, localidad: f.properties.localidad ?? null, area: Math.round(areaM2) },
    geometry: { type: "Point", coordinates: punto.map((c) => Math.round(c * 1e5) / 1e5) },
  });
}
features.sort((a, b) => b.properties.area - a.properties.area);
writeFileSync(salida, JSON.stringify({ type: "FeatureCollection", features }) + "\n");
console.log(`${features.length} barrios → ${salida}`);
