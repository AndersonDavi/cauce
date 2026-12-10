#!/usr/bin/env node
/**
 * Lugares conocidos de Barranquilla (centros comerciales, hospitales, universidades, parques, estadios, museos…) para
 * las sugerencias del buscador de la consulta pública: quien no sabe su dirección escribe «cerca del Metropolitano» o
 * «Buenavista» y aparece. La idea es la de Paradero (MIT, scripts/osm-places.mjs), reescrita aquí.
 *
 *   curl -L -o pot.geojson "https://www.datos.gov.co/api/geospatial/qui6-qeux?method=export&format=GeoJSON"
 *   node apps/web/scripts/lugares-osm.mjs apps/web/public/lugares.json pot.geojson
 *
 * Solo quedan los que caen dentro de los barrios del POT de Barranquilla (Soledad y Puerto Colombia quedan fuera). Los
 * lugares © colaboradores de OpenStreetMap (ODbL); el mapa ya lo acredita.
 *
 * Forma del archivo: [[nombre, tipo, lon, lat], …], con tipo «comercio», «salud», «estudio», «parque», «transporte» o
 * «lugar».
 */
import { readFileSync, writeFileSync } from "node:fs";

const [salida, pot] = process.argv.slice(2);
if (!salida || !pot) {
  console.error("Uso: node apps/web/scripts/lugares-osm.mjs <salida.json> <pot.geojson>");
  process.exit(1);
}

const poligonos = JSON.parse(readFileSync(pot, "utf8")).features.flatMap((f) => (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]));
function enAnillo([x, y], anillo) {
  let adentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}
const enBarranquilla = (p) => poligonos.some((pol) => enAnillo(p, pol[0]) && !pol.slice(1).some((h) => enAnillo(p, h)));

const TIPOS = [
  ["comercio", (t) => t.shop === "mall" || t.shop === "department_store" || t.amenity === "marketplace"],
  ["salud", (t) => t.amenity === "hospital" || t.healthcare === "hospital" || (t.amenity === "clinic" && /cl[ií]nica/i.test(t.name ?? ""))],
  ["estudio", (t) => ["university", "college"].includes(t.amenity)],
  ["parque", (t) => ["park", "stadium"].includes(t.leisure) || t.tourism === "zoo"],
  ["transporte", (t) => t.amenity === "bus_station" || t.aeroway === "aerodrome"],
  ["lugar", (t) => ["townhall", "library", "theatre", "courthouse", "arts_centre"].includes(t.amenity) || ["museum", "attraction"].includes(t.tourism) || t.historic === "monument" || t.amenity === "place_of_worship" && /catedral|bas[ií]lica/i.test(t.name ?? "")],
];

const caja = "(10.88,-74.9,11.06,-74.74)";
const consulta = `[out:json][timeout:120];(
  nwr["name"]["shop"~"^(mall|department_store)$"]${caja};
  nwr["name"]["amenity"~"^(hospital|clinic|university|college|marketplace|bus_station|townhall|library|theatre|courthouse|arts_centre|place_of_worship)$"]${caja};
  nwr["name"]["healthcare"="hospital"]${caja};
  nwr["name"]["leisure"~"^(park|stadium)$"]${caja};
  nwr["name"]["tourism"~"^(museum|attraction|zoo)$"]${caja};
  nwr["name"]["historic"="monument"]${caja};
  nwr["name"]["aeroway"="aerodrome"]${caja};
);out center tags;`;

const SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
let cuerpo = null;
for (const servidor of SERVIDORES) {
  try {
    const r = await fetch(servidor, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "cauce-scripts/1.0" }, body: `data=${encodeURIComponent(consulta)}` });
    if (r.ok) {
      cuerpo = await r.json();
      break;
    }
    console.error(`${servidor}: HTTP ${r.status}`);
  } catch (e) {
    console.error(`${servidor}: ${e.message}`);
  }
}
if (!cuerpo) {
  console.error("Ningún servidor de Overpass respondió. Inténtalo en unos minutos.");
  process.exit(1);
}

const redondear = (x) => Math.round(x * 1e5) / 1e5;
const vistos = new Map();
for (const el of cuerpo.elements) {
  const t = el.tags ?? {};
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  const nombre = t.name?.trim();
  if (!nombre || lat == null || lon == null || nombre.length < 4) continue;
  const tipo = TIPOS.find(([, prueba]) => prueba(t))?.[0];
  if (!tipo || !enBarranquilla([lon, lat])) continue;
  // El mismo lugar suele estar dos veces (el edificio y un punto adentro): uno por nombre y cuadra.
  const clave = `${nombre.toLowerCase()}|${Math.round(lat * 200)}|${Math.round(lon * 200)}`;
  if (!vistos.has(clave)) vistos.set(clave, [nombre, tipo, redondear(lon), redondear(lat)]);
}
const lugares = [...vistos.values()].sort((a, b) => a[0].localeCompare(b[0], "es"));
writeFileSync(salida, JSON.stringify(lugares));
const cuenta = {};
for (const l of lugares) cuenta[l[1]] = (cuenta[l[1]] ?? 0) + 1;
console.log(`${lugares.length} lugares`, cuenta);
