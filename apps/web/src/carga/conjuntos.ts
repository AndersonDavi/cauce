// Limpieza de los demás conjuntos de datos del reto: hogares, zonas de amenaza, eventos históricos y costos.
// Mismas reglas que inmuebles (limpieza.ts): se toleran nombres de columna, separador y coma decimal; lo ilegible se
// imputa o se descarta, y todo queda en un hallazgo del reporte. DESECHABLE como limpieza.ts: la oficial será la del back.

import type {
  CanalContacto,
  CostoReferencia,
  ElementoZona,
  EventoHistorico,
  GrupoSisben,
  Hallazgo,
  Hogar,
  Inmueble,
  Linea,
  Poligono,
  Posicion,
  Tenencia,
  TipoAmenaza,
  ZonasGeoJSON,
} from "@cauce/contrato";
import { booleano, categoria, clave, lista, llenos, mediana, numero, texto } from "./limpieza";

export interface Limpieza<T> {
  datos: T;
  hallazgos: Hallazgo[];
  filasLeidas: number;
  validos: number;
  columnasFaltantes: string[];
}

/** Acumula hallazgos en el orden en que aparecen los tipos. */
function cuaderno() {
  const h = new Map<Hallazgo["tipo"], Hallazgo>();
  return {
    anotar(tipo: Hallazgo["tipo"], id: string, accion: string) {
      const x = h.get(tipo) ?? { tipo, cantidad: 0, ids: [], accion };
      x.cantidad++;
      x.ids.push(id);
      h.set(tipo, x);
    },
    lista: () => [...h.values()],
  };
}

/** Agrupa filas por clave; de las repetidas conserva la más completa y lo anota. */
function sinRepetidas(filas: Record<string, string>[], claveDe: (r: Record<string, string>) => string, c: ReturnType<typeof cuaderno>, nombre: string) {
  const elegidas = new Map<string, Record<string, string>>();
  filas.forEach((r, i) => {
    const k = claveDe(r);
    if (!k) {
      c.anotar("fila_invalida", `fila ${i + 2}`, `Fila sin ${nombre}: no se usa`);
      return;
    }
    const previa = elegidas.get(k);
    if (!previa) elegidas.set(k, r);
    else {
      c.anotar("duplicado", k, "Fila repetida: se conserva una (si traen datos distintos, la más completa)");
      if (llenos(r) > llenos(previa)) elegidas.set(k, r);
    }
  });
  return elegidas;
}

const faltan = (filas: Record<string, string>[], obligatorias: string[]) => {
  const cabecera = new Set(Object.keys(filas[0] ?? {}));
  return obligatorias.filter((c) => !cabecera.has(c));
};

// ---------- Hogares ----------

export const COLUMNAS_HOGARES = [
  "id_hogar", "id_inmueble", "num_personas", "menores_5", "adultos_mayores", "personas_discapacidad", "jefe_hogar_sexo",
  "jefe_hogar_rango_edad", "grupo_sisben", "tenencia", "canal_contacto_preferido", "telefono_enmascarado", "acepta_notificaciones",
];

const SISBEN: GrupoSisben[] = ["A", "B", "C", "D", "Sin encuesta"];
const TENENCIAS: Tenencia[] = ["Propia", "Arriendo", "Posesión sin título", "Familiar/cedida"];
const CANALES: CanalContacto[] = ["WhatsApp", "Llamada", "SMS", "Visita presencial"];
const RANGOS: Hogar["jefe_hogar_rango_edad"][] = ["18-28", "29-45", "46-60", "60+"];

/** SISBÉN IV trae subgrupos (A1…D21): cuenta el grupo. */
function sisben(v: string | undefined): GrupoSisben | null {
  const k = clave(texto(v)).replace(/\s/g, "");
  if (!k) return null;
  if (k.startsWith("sin") || k === "ninguno" || k === "no") return "Sin encuesta";
  const g = k[0]!.toUpperCase();
  return (["A", "B", "C", "D"] as const).find((x) => x === g) ?? null;
}

/** Un teléfono completo se guarda enmascarado: 3 primeros y 4 últimos dígitos (Ley 1581). */
function enmascarar(v: string): { valor: string; cambio: boolean } {
  const t = texto(v);
  if (t.includes("*")) return { valor: t, cambio: false };
  const d = t.replace(/\D/g, "");
  if (d.length < 7) return { valor: t, cambio: false };
  return { valor: `${d.slice(0, 3)}***${d.slice(-4)}`, cambio: true };
}

/**
 * Hogares: cada uno debe pertenecer a un inmueble de la versión vigente. Los teléfonos completos se enmascaran;
 * el consentimiento para notificar, si no viene claro, se toma como "no".
 */
export function limpiarHogares(filas: Record<string, string>[], inmuebles: Inmueble[]): Limpieza<Hogar[]> {
  const columnasFaltantes = faltan(filas, ["id_hogar", "id_inmueble"]);
  if (columnasFaltantes.length) return { datos: [], hallazgos: [], filasLeidas: filas.length, validos: 0, columnasFaltantes };
  const c = cuaderno();
  const existen = new Set(inmuebles.map((i) => i.id_inmueble));
  const hogares: Hogar[] = [];
  const pendientes: { h: Hogar; campo: "num_personas" | "menores_5" | "adultos_mayores" | "personas_discapacidad" }[] = [];

  for (const [id, r] of sinRepetidas(filas, (r) => texto(r.id_hogar), c, "identificador de hogar")) {
    const id_inmueble = texto(r.id_inmueble);
    if (!existen.has(id_inmueble)) {
      c.anotar("fila_invalida", id, "Hogar de un inmueble que no existe en la versión vigente: no se usa");
      continue;
    }
    let corregido = false;
    const elegir = <T extends string>(v: T | null, porDefecto: T) => {
      if (v === null) corregido = true;
      return v ?? porDefecto;
    };
    const tel = enmascarar(r.telefono_enmascarado ?? "");
    if (tel.cambio) c.anotar("dato_sensible", id, "Teléfono completo: se guarda enmascarado (3 primeros y 4 últimos dígitos)");
    const h: Hogar = {
      id_hogar: id,
      id_inmueble,
      num_personas: 0,
      menores_5: 0,
      adultos_mayores: 0,
      personas_discapacidad: 0,
      jefe_hogar_sexo: elegir(categoria(r.jefe_hogar_sexo, ["F", "M"] as const, { mujer: "F", femenin: "F", hombre: "M", masculin: "M" }), "F"),
      jefe_hogar_rango_edad: elegir(categoria(r.jefe_hogar_rango_edad, RANGOS, { "60": "60+" }), "29-45"),
      grupo_sisben: elegir(sisben(r.grupo_sisben), "Sin encuesta"),
      tenencia: elegir(categoria(r.tenencia, TENENCIAS, { posesion: "Posesión sin título", arrend: "Arriendo", famil: "Familiar/cedida", cedid: "Familiar/cedida" }), "Arriendo"),
      canal_contacto_preferido: elegir(categoria(r.canal_contacto_preferido, CANALES, { whats: "WhatsApp", llam: "Llamada", mensaje: "SMS", visita: "Visita presencial" }), "Visita presencial"),
      telefono_enmascarado: tel.valor,
      acepta_notificaciones: booleano(r.acepta_notificaciones) ?? false,
    };
    for (const campo of ["num_personas", "menores_5", "adultos_mayores", "personas_discapacidad"] as const) {
      const v = numero(r[campo]);
      if (v !== null && (Number.isNaN(v) || v < 0)) pendientes.push({ h, campo });
      else h[campo] = Math.round(v ?? 0);
    }
    if (corregido) c.anotar("valor_corregido", id, "Categoría ilegible (sexo, edad, SISBÉN, tenencia o canal): se usa la opción más prudente o la más común");
    hogares.push(h);
  }
  for (const { h, campo } of pendientes) {
    h[campo] = mediana(hogares.filter((o) => !pendientes.some((p) => p.h === o && p.campo === campo)).map((o) => o[campo])) ?? 0;
    c.anotar("valor_corregido", h.id_hogar, "Número ilegible: se usa la mediana de los hogares");
  }
  return { datos: hogares, hallazgos: c.lista(), filasLeidas: filas.length, validos: hogares.length, columnasFaltantes };
}

// ---------- Zonas ----------

const TIPOS: TipoAmenaza[] = ["inundacion", "deslizamiento", "incendio_forestal"];
const SINONIMOS_TIPO: Record<string, TipoAmenaza> = { inund: "inundacion", desliz: "deslizamiento", remocion: "deslizamiento", incend: "incendio_forestal", vegetal: "incendio_forestal" };

const coordenadasValidas = (anillo: unknown): anillo is Posicion[] =>
  Array.isArray(anillo) && anillo.length >= 2 && anillo.every((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));

/**
 * Zonas de amenaza (GeoJSON): cada elemento es un polígono de amenaza alta o media, o un cauce (línea). Las
 * propiedades se normalizan igual que las columnas de un CSV; un elemento sin geometría válida o sin zona no se usa.
 */
export function limpiarZonas(textoGeojson: string): Limpieza<ZonasGeoJSON> {
  const vacio: ZonasGeoJSON = { type: "FeatureCollection", features: [] };
  let crudo: { features?: unknown[] };
  try {
    crudo = JSON.parse(textoGeojson.replace(/^﻿/, "")) as { features?: unknown[] };
  } catch {
    return { datos: vacio, hallazgos: [], filasLeidas: 0, validos: 0, columnasFaltantes: ["(el archivo no es un GeoJSON válido)"] };
  }
  if (!Array.isArray(crudo.features)) return { datos: vacio, hallazgos: [], filasLeidas: 0, validos: 0, columnasFaltantes: ["features"] };
  const c = cuaderno();
  const vistos = new Set<string>();
  const features: ZonasGeoJSON["features"] = [];

  crudo.features.forEach((f, i) => {
    const feature = f as { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> };
    const p = Object.fromEntries(Object.entries(feature.properties ?? {}).map(([k, v]) => [clave(k).replace(/[^a-z0-9]+/g, "_"), v]));
    const g = feature.geometry;
    const id_zona = texto(String(p.id_zona ?? "")).toUpperCase();
    const esPoligono = g?.type === "Polygon" && Array.isArray(g.coordinates) && coordenadasValidas((g.coordinates as unknown[])[0]);
    const esLinea = g?.type === "LineString" && coordenadasValidas(g.coordinates);
    const etiqueta = id_zona || `elemento ${i + 1}`;
    if (!id_zona || (!esPoligono && !esLinea)) {
      c.anotar("fila_invalida", etiqueta, "Elemento sin zona o sin geometría válida (polígono o línea): no se usa");
      return;
    }
    let corregido = false;
    // El elemento sale de la geometría si no viene: polígono = zona, línea = cauce.
    const elementoDado = clave(String(p.elemento ?? ""));
    const elemento: "zona" | "cauce" = esLinea ? "cauce" : "zona";
    if (elementoDado !== elemento) corregido = true;
    const nivel = esPoligono ? categoria(String(p.nivel_amenaza ?? ""), ["alta", "media"] as const, { alto: "alta", medio: "media" }) : null;
    if (esPoligono && !nivel) {
      c.anotar("fila_invalida", etiqueta, "Polígono sin nivel de amenaza (alta o media): no se usa");
      return;
    }
    const k = `${id_zona}-${elemento}-${nivel ?? "cauce"}`;
    if (vistos.has(k)) {
      c.anotar("duplicado", k, "Elemento repetido (misma zona, tipo y nivel): se conserva el primero");
      return;
    }
    vistos.add(k);
    let tipo = categoria(String(p.tipo_amenaza ?? ""), TIPOS, SINONIMOS_TIPO);
    if (!tipo) {
      tipo = id_zona.startsWith("ZD") ? "deslizamiento" : id_zona.startsWith("ZF") ? "incendio_forestal" : "inundacion";
      corregido = true;
    }
    const umbral = p.umbral_lluvia_mm_h == null || p.umbral_lluvia_mm_h === "" ? null : numero(String(p.umbral_lluvia_mm_h));
    if (umbral !== null && Number.isNaN(umbral)) corregido = true;
    const props = {
      id_zona,
      nombre_zona: String(p.nombre_zona ?? id_zona),
      tipo_amenaza: tipo,
      fuente: String(p.fuente ?? ""),
      localidad: String(p.localidad ?? ""),
      barrios: Array.isArray(p.barrios) ? (p.barrios as unknown[]).map(String) : lista(String(p.barrios ?? "")),
      umbral_lluvia_mm_h: umbral === null || Number.isNaN(umbral) ? null : umbral,
      elemento,
      nivel_amenaza: nivel,
    } as ElementoZona;
    if (corregido) c.anotar("valor_corregido", k, "Tipo, elemento o umbral ilegible: el tipo sale del código de la zona y el elemento de la geometría");
    features.push({ type: "Feature", id: k, geometry: g as Poligono | Linea, properties: props });
  });
  return { datos: { type: "FeatureCollection", features }, hallazgos: c.lista(), filasLeidas: crudo.features.length, validos: features.length, columnasFaltantes: [] };
}

// ---------- Eventos ----------

export const COLUMNAS_EVENTOS = [
  "id_evento", "fecha", "tipo_evento", "id_zona", "barrio", "latitud", "longitud", "lluvia_mm_24h", "viviendas_afectadas",
  "viviendas_destruidas", "personas_afectadas", "personas_heridas", "atendido_por",
];

/** Fecha a ISO (AAAA-MM-DD): acepta también DD/MM/AAAA y DD-MM-AAAA. */
function fechaIso(v: string | undefined): string | null {
  const t = texto(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return null;
}

/** Eventos históricos: cada uno de una zona existente y con fecha legible. Los barrios se normalizan con las zonas. */
export function limpiarEventos(filas: Record<string, string>[], zonas: ZonasGeoJSON): Limpieza<EventoHistorico[]> {
  const columnasFaltantes = faltan(filas, ["id_evento", "fecha", "id_zona"]);
  if (columnasFaltantes.length) return { datos: [], hallazgos: [], filasLeidas: filas.length, validos: 0, columnasFaltantes };
  const c = cuaderno();
  const existen = new Set(zonas.features.map((f) => f.properties.id_zona));
  const barrios = new Map<string, string>();
  for (const f of zonas.features) for (const b of f.properties.barrios) barrios.set(clave(b), b);
  const eventos: EventoHistorico[] = [];
  for (const [id, r] of sinRepetidas(filas, (r) => texto(r.id_evento), c, "identificador de evento")) {
    const id_zona = texto(r.id_zona).toUpperCase();
    const fecha = fechaIso(r.fecha);
    if (!existen.has(id_zona) || !fecha) {
      c.anotar("fila_invalida", id, "Evento de una zona que no existe o sin fecha legible: no se usa");
      continue;
    }
    const barrioCrudo = texto(r.barrio);
    const barrio = barrios.get(clave(barrioCrudo)) ?? barrioCrudo;
    if (barrio !== barrioCrudo) c.anotar("barrio_inconsistente", id, "Nombre del barrio normalizado según las zonas");
    let corregido = false;
    const num = (campo: string, entero = false) => {
      const v = numero(r[campo]);
      if (v !== null && Number.isNaN(v)) {
        corregido = true;
        return 0;
      }
      return entero ? Math.round(v ?? 0) : (v ?? 0);
    };
    eventos.push({
      id_evento: id,
      fecha,
      tipo_evento: texto(r.tipo_evento),
      id_zona,
      barrio,
      latitud: num("latitud"),
      longitud: num("longitud"),
      lluvia_mm_24h: num("lluvia_mm_24h"),
      viviendas_afectadas: num("viviendas_afectadas", true),
      viviendas_destruidas: num("viviendas_destruidas", true),
      personas_afectadas: num("personas_afectadas", true),
      personas_heridas: num("personas_heridas", true),
      atendido_por: texto(r.atendido_por),
    });
    if (corregido) c.anotar("valor_corregido", id, "Número ilegible: se toma como 0");
  }
  return { datos: eventos, hallazgos: c.lista(), filasLeidas: filas.length, validos: eventos.length, columnasFaltantes };
}

// ---------- Costos ----------

export const COLUMNAS_COSTOS = ["intervencion", "unidad", "costo_referencia_cop"];

/** Costos de referencia: cada intervención con un costo positivo. El plan los reconoce por palabras clave. */
export function limpiarCostos(filas: Record<string, string>[]): Limpieza<CostoReferencia[]> {
  const columnasFaltantes = faltan(filas, ["intervencion", "costo_referencia_cop"]);
  if (columnasFaltantes.length) return { datos: [], hallazgos: [], filasLeidas: filas.length, validos: 0, columnasFaltantes };
  const c = cuaderno();
  const costos: CostoReferencia[] = [];
  for (const [, r] of sinRepetidas(filas, (r) => clave(texto(r.intervencion)), c, "intervención")) {
    const costo = numero(r.costo_referencia_cop);
    if (costo === null || Number.isNaN(costo) || costo <= 0) {
      c.anotar("fila_invalida", texto(r.intervencion), "Costo vacío, ilegible o no positivo: no se usa");
      continue;
    }
    costos.push({ intervencion: texto(r.intervencion), unidad: texto(r.unidad), costo_referencia_cop: costo });
  }
  return { datos: costos, hallazgos: c.lista(), filasLeidas: filas.length, validos: costos.length, columnasFaltantes };
}

// ---------- Versiones ----------

/** Clave de cada registro para mezclar versiones y compararlas. */
export const CLAVE = {
  inmuebles: (x: Inmueble) => x.id_inmueble,
  hogares: (x: Hogar) => x.id_hogar,
  zonas: (x: ZonasGeoJSON["features"][number]) => String(x.id ?? `${x.properties.id_zona}-${x.properties.elemento}-${x.properties.nivel_amenaza ?? "cauce"}`),
  eventos: (x: EventoHistorico) => x.id_evento,
  costos: (x: CostoReferencia) => clave(x.intervencion),
};

/** "Solo cambios": la versión vigente con los registros del archivo agregados o reemplazados. */
export function fusionarPor<T>(vigentes: T[], cambios: T[], claveDe: (x: T) => string): T[] {
  const m = new Map(vigentes.map((x) => [claveDe(x), x]));
  for (const x of cambios) m.set(claveDe(x), x);
  return [...m.values()];
}

/** Registros nuevos, retirados y con datos distintos entre dos versiones. */
export function diferenciaPor<T>(antes: T[], despues: T[], claveDe: (x: T) => string) {
  const previos = new Map(antes.map((x) => [claveDe(x), JSON.stringify(x)]));
  const actuales = new Set(despues.map(claveDe));
  return {
    nuevos: despues.filter((x) => !previos.has(claveDe(x))).length,
    retirados: antes.filter((x) => !actuales.has(claveDe(x))).length,
    cambiados: despues.filter((x) => previos.has(claveDe(x)) && previos.get(claveDe(x)) !== JSON.stringify(x)).length,
  };
}

// ---------- Plantillas ----------

export function plantillaDe(columnas: readonly string[], ejemplo: string[]): string {
  return `${columnas.join(",")}\n${ejemplo.map((v) => (v.includes(",") ? `"${v}"` : v)).join(",")}\n`;
}

export const EJEMPLO_HOGAR = ["HOG-01001", "INM-00001", "4", "1", "0", "0", "F", "29-45", "A", "Posesión sin título", "WhatsApp", "300***1234", "True"];
export const EJEMPLO_EVENTO = ["EVT-0901", "2026-10-03", "Inundación", "ZI-01", "San Isidro", "10.9674", "-74.7812", "85.5", "3", "0", "11", "0", "Defensa Civil"];
export const EJEMPLO_COSTO = ["Muro de contención en ladera", "metro lineal", "3200000"];

/** Una zona de ejemplo: un polígono de amenaza alta (cuadrado pequeño). */
export function plantillaZonas(): string {
  const anillo = [[-74.81, 10.97], [-74.8, 10.97], [-74.8, 10.98], [-74.81, 10.98], [-74.81, 10.97]];
  return JSON.stringify(
    {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Polygon", coordinates: [anillo] },
          properties: {
            id_zona: "ZI-99",
            nombre_zona: "Inundación Ejemplo",
            tipo_amenaza: "inundacion",
            fuente: "Desbordamiento de cauce",
            localidad: "Localidad Suroriente",
            barrios: "Barrio A, Barrio B",
            umbral_lluvia_mm_h: 40,
            elemento: "zona",
            nivel_amenaza: "alta",
          },
        },
      ],
    },
    null,
    2,
  );
}
