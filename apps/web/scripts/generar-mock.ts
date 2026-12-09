// Genera los datos de ejemplo del modo mock (apps/web/public/mock) a partir del sample.
// Limpieza DESECHABLE: cuando la carga del back (issue #2) esté lista, el mock se genera con la suya y esto se borra.
// Uso: npx tsx apps/web/scripts/generar-mock.ts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  Carga,
  CostoReferencia,
  ElementoZona,
  EstacionLluvia,
  EstadoEstructural,
  EventoHistorico,
  Hallazgo,
  Hogar,
  Inmueble,
  LecturaLluvia,
  MarcaCalidad,
  Material,
  Poligono,
  Posicion,
  ZonasGeoJSON,
} from "@cauce/contrato";

const RAIZ = join(import.meta.dirname, "..", "..", "..");
const SAMPLE = join(RAIZ, "data", "sample");
const SALIDA = join(RAIZ, "apps", "web", "public", "mock");

// ---------- CSV ----------

function leerCsv(archivo: string): Record<string, string>[] {
  const texto = readFileSync(join(SAMPLE, archivo), "utf8").replace(/^﻿/, "");
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = "";
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else campo += c;
  }
  if (campo !== "" || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  const [cabecera, ...datos] = filas.filter((f) => f.some((v) => v !== ""));
  return datos.map((f) => Object.fromEntries(cabecera!.map((k, i) => [k, f[i] ?? ""])));
}

const texto = (v: string | undefined) => (v ?? "").trim();
const numero = (v: string | undefined): number | null => (texto(v) === "" ? null : Number(v));
const entero = (v: string | undefined) => Math.round(numero(v) ?? 0);
const booleano = (v: string | undefined): boolean | null => (texto(v) === "" ? null : texto(v).toLowerCase() === "true");
const lista = (v: string | undefined) => texto(v).split(",").map((s) => s.trim()).filter(Boolean);
const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// ---------- Zonas ----------

const crudoZonas = JSON.parse(readFileSync(join(SAMPLE, "zonas_amenaza.geojson"), "utf8")) as {
  features: { type: "Feature"; geometry: ZonasGeoJSON["features"][number]["geometry"]; properties: Record<string, unknown> }[];
};

const zonas: ZonasGeoJSON = {
  type: "FeatureCollection",
  features: crudoZonas.features.map((f) => {
    const p = f.properties;
    const props = {
      id_zona: String(p.id_zona),
      nombre_zona: String(p.nombre_zona),
      tipo_amenaza: p.tipo_amenaza,
      fuente: String(p.fuente),
      localidad: String(p.localidad),
      barrios: lista(String(p.barrios ?? "")),
      umbral_lluvia_mm_h: p.umbral_lluvia_mm_h == null ? null : Number(p.umbral_lluvia_mm_h),
      elemento: p.elemento,
      nivel_amenaza: p.nivel_amenaza ?? null,
    } as ElementoZona;
    return { type: "Feature", id: `${props.id_zona}-${props.elemento}-${props.nivel_amenaza ?? "cauce"}`, geometry: f.geometry, properties: props };
  }),
};

/** Nombre oficial de cada barrio según las zonas, indexado sin tildes ni mayúsculas. */
const barriosOficiales = new Map<string, string>();
for (const f of zonas.features) for (const b of f.properties.barrios) barriosOficiales.set(clave(b), b);

function dentro(punto: Posicion, poligono: Poligono): boolean {
  const [x, y] = punto;
  let adentro = false;
  for (const anillo of poligono.coordinates) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i]!;
      const [xj, yj] = anillo[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
    }
  }
  return adentro;
}

function poligonoMedio(id_zona: string): Poligono | undefined {
  const f = zonas.features.find((z) => z.properties.id_zona === id_zona && z.properties.elemento === "zona" && z.properties.nivel_amenaza === "media");
  return f?.geometry.type === "Polygon" ? f.geometry : undefined;
}

// ---------- Inmuebles ----------

const hallazgos = new Map<Hallazgo["tipo"], Hallazgo>();
function anotar(tipo: Hallazgo["tipo"], id: string, accion: string) {
  const h = hallazgos.get(tipo) ?? { tipo, cantidad: 0, ids: [], accion };
  h.cantidad++;
  h.ids.push(id);
  hallazgos.set(tipo, h);
}

const crudoInmuebles = leerCsv("inmuebles.csv");
const vistos = new Set<string>();
const inmuebles: Inmueble[] = [];

for (const r of crudoInmuebles) {
  const id = texto(r.id_inmueble);
  if (vistos.has(id)) {
    anotar("duplicado", id, "Fila repetida: se conserva la primera");
    continue;
  }
  vistos.add(id);
  const marcas: MarcaCalidad[] = [];

  let latitud = numero(r.latitud) ?? 0;
  let longitud = numero(r.longitud) ?? 0;
  if (latitud < 0 && longitud > 0) {
    [latitud, longitud] = [longitud, latitud];
    marcas.push("coordenadas_invertidas_corregidas");
    anotar("coordenadas_invertidas", id, "Latitud y longitud intercambiadas");
  }

  const barrioCrudo = texto(r.barrio);
  const barrio = barriosOficiales.get(clave(barrioCrudo)) ?? barrioCrudo;
  if (barrio !== barrioCrudo) {
    marcas.push("barrio_normalizado");
    anotar("barrio_inconsistente", id, "Nombre del barrio normalizado según las zonas");
  }

  const anio = entero(r.anio_construccion_aprox);
  const visita = texto(r.fecha_ultima_visita) || null;
  if (anio === 2026) {
    marcas.push("construccion_nueva");
    anotar("construccion_nueva", id, "Construcción nueva en zona de amenaza: pasa a vigilar y controlar la ocupación");
  }
  if (!visita) {
    marcas.push("sin_visita_tecnica");
    anotar("sin_visita_tecnica", id, "Nunca visitado por Gestión del Riesgo");
  }

  inmuebles.push({
    id_inmueble: id,
    codigo_predial: texto(r.codigo_predial) || null,
    direccion_aprox: texto(r.direccion_aprox),
    barrio,
    localidad: texto(r.localidad),
    latitud,
    longitud,
    id_zona: texto(r.id_zona),
    tipo_amenaza: texto(r.tipo_amenaza) as Inmueble["tipo_amenaza"],
    fuente_amenaza: texto(r.fuente_amenaza),
    nivel_amenaza: texto(r.nivel_amenaza) as Inmueble["nivel_amenaza"],
    distancia_cauce_m: numero(r.distancia_cauce_m),
    distancia_vegetacion_m: numero(r.distancia_vegetacion_m),
    pendiente_terreno_pct: numero(r.pendiente_terreno_pct),
    uso: texto(r.uso) as Inmueble["uso"],
    estrato: entero(r.estrato),
    tipo_ocupacion: texto(r.tipo_ocupacion) as Inmueble["tipo_ocupacion"],
    material_predominante: (texto(r.material_predominante) || null) as Material | null,
    num_pisos: entero(r.num_pisos),
    anio_construccion_aprox: anio,
    estado_estructural: (texto(r.estado_estructural) || null) as EstadoEstructural | null,
    area_construida_m2: entero(r.area_construida_m2),
    tiene_alcantarillado: booleano(r.tiene_alcantarillado) ?? false,
    tiene_muro_contencion: booleano(r.tiene_muro_contencion),
    eventos_previos: entero(r.eventos_previos),
    fecha_ultimo_evento: texto(r.fecha_ultimo_evento) || null,
    num_hogares: entero(r.num_hogares),
    num_personas: entero(r.num_personas),
    menores_5: entero(r.menores_5),
    adultos_mayores: entero(r.adultos_mayores),
    personas_discapacidad: entero(r.personas_discapacidad),
    avaluo_catastral_cop: numero(r.avaluo_catastral_cop),
    fecha_ultima_visita: visita,
    marcas,
  });
}

// Vacíos: moda de la zona, marcada.
function moda<T>(valores: T[]): T | undefined {
  const c = new Map<T, number>();
  for (const v of valores) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}
for (const inm of inmuebles) {
  const vecinos = inmuebles.filter((o) => o.id_zona === inm.id_zona);
  if (inm.material_predominante === null) {
    inm.material_predominante = moda(vecinos.map((o) => o.material_predominante).filter((v): v is Material => v !== null)) ?? null;
    inm.marcas.push("material_imputado");
    anotar("vacio_material", inm.id_inmueble, "Sin dato: se usa el material más común de la zona");
  }
  if (inm.estado_estructural === null) {
    inm.estado_estructural = moda(vecinos.map((o) => o.estado_estructural).filter((v): v is EstadoEstructural => v !== null)) ?? null;
    inm.marcas.push("estado_imputado");
    anotar("vacio_estado", inm.id_inmueble, "Sin dato: se usa el estado más común de la zona");
  }
}

// Control: la amenaza baja queda fuera de los polígonos por diseño; alta y media deberían caer dentro.
const fuera = inmuebles.filter((i) => {
  const p = poligonoMedio(i.id_zona);
  return i.nivel_amenaza !== "baja" && p ? !dentro([i.longitud, i.latitud], p) : false;
});

// ---------- Resto de tablas ----------

const hogares: Hogar[] = leerCsv("hogares.csv").map((r) => ({
  id_hogar: texto(r.id_hogar),
  id_inmueble: texto(r.id_inmueble),
  num_personas: entero(r.num_personas),
  menores_5: entero(r.menores_5),
  adultos_mayores: entero(r.adultos_mayores),
  personas_discapacidad: entero(r.personas_discapacidad),
  jefe_hogar_sexo: texto(r.jefe_hogar_sexo) as Hogar["jefe_hogar_sexo"],
  jefe_hogar_rango_edad: texto(r.jefe_hogar_rango_edad) as Hogar["jefe_hogar_rango_edad"],
  grupo_sisben: texto(r.grupo_sisben) as Hogar["grupo_sisben"],
  tenencia: texto(r.tenencia) as Hogar["tenencia"],
  canal_contacto_preferido: texto(r.canal_contacto_preferido) as Hogar["canal_contacto_preferido"],
  telefono_enmascarado: texto(r.telefono_enmascarado),
  acepta_notificaciones: booleano(r.acepta_notificaciones) ?? false,
}));

const eventos: EventoHistorico[] = leerCsv("eventos_historicos.csv").map((r) => ({
  id_evento: texto(r.id_evento),
  fecha: texto(r.fecha),
  tipo_evento: texto(r.tipo_evento),
  id_zona: texto(r.id_zona),
  barrio: barriosOficiales.get(clave(texto(r.barrio))) ?? texto(r.barrio),
  latitud: numero(r.latitud) ?? 0,
  longitud: numero(r.longitud) ?? 0,
  lluvia_mm_24h: numero(r.lluvia_mm_24h) ?? 0,
  viviendas_afectadas: entero(r.viviendas_afectadas),
  viviendas_destruidas: entero(r.viviendas_destruidas),
  personas_afectadas: entero(r.personas_afectadas),
  personas_heridas: entero(r.personas_heridas),
  atendido_por: texto(r.atendido_por),
}));

const estaciones: EstacionLluvia[] = leerCsv("estaciones_lluvia.csv").map((r) => ({
  id_estacion: texto(r.id_estacion),
  nombre: texto(r.nombre),
  latitud: numero(r.latitud) ?? 0,
  longitud: numero(r.longitud) ?? 0,
  zonas_cubiertas: lista(r.zonas_cubiertas),
}));

const lluvia: LecturaLluvia[] = leerCsv("lluvia_horaria_sep2026.csv").map((r) => ({
  id_estacion: texto(r.id_estacion),
  fecha_hora: texto(r.fecha_hora),
  lluvia_mm: numero(r.lluvia_mm) ?? 0,
}));

const costos: CostoReferencia[] = leerCsv("costos_referencia.csv").map((r) => ({
  intervencion: texto(r.intervencion),
  unidad: texto(r.unidad),
  costo_referencia_cop: numero(r.costo_referencia_cop) ?? 0,
}));

// ---------- Carga y salida ----------

const orden: Hallazgo["tipo"][] = ["duplicado", "coordenadas_invertidas", "barrio_inconsistente", "vacio_material", "vacio_estado", "construccion_nueva", "sin_visita_tecnica"];
const carga: Carga = {
  id_carga: "carga-001",
  fecha: "2026-12-09T10:00:00-05:00",
  usuario: "datos.demo",
  estado: "lista",
  inmuebles: inmuebles.length,
  hogares: hogares.length,
  reporte: {
    archivo: "inmuebles.csv",
    filas_leidas: crudoInmuebles.length,
    filas_validas: inmuebles.length,
    hallazgos: orden.map((t) => hallazgos.get(t)).filter((h): h is Hallazgo => h !== undefined),
  },
};

mkdirSync(SALIDA, { recursive: true });
const salida: Record<string, unknown> = { zonas, inmuebles, hogares, eventos, estaciones, lluvia, costos, carga };
for (const [nombre, datos] of Object.entries(salida)) {
  writeFileSync(join(SALIDA, `${nombre}.json`), JSON.stringify(datos));
}

console.log(`Inmuebles: ${crudoInmuebles.length} leídos, ${inmuebles.length} válidos. Hogares: ${hogares.length}.`);
for (const h of carga.reporte.hallazgos) console.log(`  ${h.tipo}: ${h.cantidad}`);
console.log(`Amenaza alta o media fuera de su zona:${fuera.length}${fuera.length ? ` → ${fuera.slice(0, 10).map((i) => i.id_inmueble).join(", ")}` : ""}`);
console.log(`Salida: ${SALIDA}`);
