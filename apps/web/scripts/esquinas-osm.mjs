#!/usr/bin/env node
/**
 * Las esquinas de las calles numeradas de Barranquilla, para ubicar una dirección («Calle 72 # 41C-64») en el mapa de
 * la consulta pública sin mandarla a ningún servicio: la dirección se resuelve en el navegador, en la esquina de sus dos
 * calles y corrida por la placa hacia la esquina siguiente. La idea es la de Paradero (MIT), reescrita aquí.
 *
 *   curl -L -o pot.geojson "https://www.datos.gov.co/api/geospatial/qui6-qeux?method=export&format=GeoJSON"
 *   node apps/web/scripts/esquinas-osm.mjs apps/web/public/esquinas.json pot.geojson
 *
 * Baja de OpenStreetMap (Overpass) las vías con nombre y guarda, por cada calle, carrera, diagonal o transversal con
 * número, las vías numeradas que la cruzan y dónde. Solo quedan las esquinas dentro de los barrios del POT de Barranquilla
 * (datos.gov.co, qui6-qeux, CC BY-SA 4.0): Soledad repite la misma numeración y una «Calle 72 # 11» caería allá. Con
 * OSM_CRUDO=<archivo> se guarda (o se reusa) la respuesta de Overpass, que a veces tarda en atender. Las calles © colaboradores de OpenStreetMap (ODbL); el mapa ya lo
 * acredita.
 *
 * Forma del archivo: { "c72": { "k41c": [lon, lat], ... }, ... }. La clave es el tipo (c calle, k carrera, d diagonal,
 * t transversal) y el número tal como se escribe en la placa, en minúscula («45d», «21bbis»). Cada cruce queda en las
 * dos calles. Si una vía doble cruza dos veces, va el promedio.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [salida, pot] = process.argv.slice(2);
if (!salida || !pot) {
  console.error("Uso: node apps/web/scripts/esquinas-osm.mjs <salida.json> <pot.geojson>");
  process.exit(1);
}

// Polígonos de los barrios de Barranquilla, con su caja para descartar rápido.
const poligonos = JSON.parse(readFileSync(pot, "utf8")).features.flatMap((f) => (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]));
const cajas = poligonos.map((p) => {
  const xs = p[0].map((c) => c[0]);
  const ys = p[0].map((c) => c[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
});
function enAnillo([x, y], anillo) {
  let adentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
  }
  return adentro;
}
// Las calles de borde quedan justo en la raya entre barrios: se cuenta adentro hasta ~30 m afuera.
const M = 0.0003;
const enBarranquilla = (p) =>
  poligonos.some((pol, i) => {
    const k = cajas[i];
    if (p[0] < k[0] - M || p[0] > k[2] + M || p[1] < k[1] - M || p[1] > k[3] + M) return false;
    return [[0, 0], [M, 0], [-M, 0], [0, M], [0, -M]].some(([dx, dy]) => enAnillo([p[0] + dx, p[1] + dy], pol[0]));
  });

// Barranquilla y Soledad (sur, oeste, norte, este): cubre las zonas de amenaza con margen.
const CAJA = [10.88, -74.92, 11.07, -74.74];
const SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const consulta = `[out:json][timeout:180];way["highway"]["name"~"^(Calle|Carrera|Diagonal|Transversal|Avenida)",i](${CAJA.join(",")});out body;>;out skel qt;`;

let cuerpo = process.env.OSM_CRUDO && existsSync(process.env.OSM_CRUDO) ? JSON.parse(readFileSync(process.env.OSM_CRUDO, "utf8")) : null;
// Los servidores públicos se llenan: se reintenta cada uno esperando más cada vez.
const intentos = [0, 30, 90].flatMap((espera) => SERVIDORES.map((servidor) => ({ servidor, espera })));
for (const { servidor, espera } of intentos) {
  if (cuerpo) break;
  if (espera) await new Promise((listo) => setTimeout(listo, espera * 1000));
  try {
    const r = await fetch(servidor, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "cauce-scripts/1.0" }, body: `data=${encodeURIComponent(consulta)}` });
    if (r.ok) {
      cuerpo = await r.json();
      continue;
    }
    console.error(`${servidor}: ${r.status}`);
  } catch (e) {
    console.error(`${servidor}: ${e.message}`);
  }
}
if (!cuerpo) {
  console.error("Ningún servidor de Overpass respondió.");
  process.exit(1);
}
if (process.env.OSM_CRUDO && !existsSync(process.env.OSM_CRUDO)) writeFileSync(process.env.OSM_CRUDO, JSON.stringify(cuerpo));

const TIPOS = { calle: "c", carrera: "k", diagonal: "d", transversal: "t" };
/** «Calle 45D», «Carrera 21B Bis», «Avenida Carrera 46», «Calle 30 (Avenida Murillo)» → c45d, k21bbis, k46, c30. */
function clave(nombre) {
  const s = nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const m = s.match(/\b(calle|carrera|diagonal|transversal)\s+(\d{1,3})\s*([a-h])?\b\s*(bis)?/);
  return m ? `${TIPOS[m[1]]}${m[2]}${m[3] ?? ""}${m[4] ? "bis" : ""}` : null;
}

const nodos = new Map();
const callesDeNodo = new Map();
for (const e of cuerpo.elements) if (e.type === "node") nodos.set(e.id, [e.lon, e.lat]);
for (const e of cuerpo.elements) {
  if (e.type !== "way") continue;
  const c = clave(e.tags?.name ?? "");
  if (!c) continue;
  for (const n of e.nodes) {
    if (!callesDeNodo.has(n)) callesDeNodo.set(n, new Set());
    callesDeNodo.get(n).add(c);
  }
}

// Cruce → lista de puntos (una vía doble cruza dos veces; se promedian).
const cruces = new Map();
for (const [n, calles] of callesDeNodo) {
  if (calles.size < 2) continue;
  const p = nodos.get(n);
  if (!p || !enBarranquilla(p)) continue;
  const lista = [...calles];
  for (const a of lista)
    for (const b of lista) {
      if (a === b) continue;
      const k = `${a}|${b}`;
      if (!cruces.has(k)) cruces.set(k, []);
      cruces.get(k).push(p);
    }
}

const salidaJson = {};
for (const [k, puntos] of cruces) {
  const [a, b] = k.split("|");
  // Puntos a más de ~600 m entre sí son dos tramos distintos de la misma pareja de nombres: se queda el primero.
  const cerca = puntos.filter((p) => Math.abs(p[0] - puntos[0][0]) < 0.006 && Math.abs(p[1] - puntos[0][1]) < 0.006);
  const lon = cerca.reduce((s, p) => s + p[0], 0) / cerca.length;
  const lat = cerca.reduce((s, p) => s + p[1], 0) / cerca.length;
  (salidaJson[a] ??= {})[b] = [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
}

const ordenado = Object.fromEntries(Object.keys(salidaJson).sort().map((k) => [k, salidaJson[k]]));
writeFileSync(salida, JSON.stringify(ordenado));
console.log(`${Object.keys(ordenado).length} vías numeradas, ${cruces.size / 2} esquinas → ${salida}`);
