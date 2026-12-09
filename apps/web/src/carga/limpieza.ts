// Limpieza de una carga de inmuebles (CSV del sample) y su reporte de calidad. La usan el script que genera el mock
// y la vista "Cargar datos" en modo mock. DESECHABLE: cuando POST /cargas del back (issue #2) esté listo, la limpieza
// oficial es la suya y esto queda solo para el modo mock.
// No depende del navegador ni de Node: recibe texto y devuelve datos.

import type { DiferenciaCargas, EstadoEstructural, Hallazgo, Inmueble, MarcaCalidad, Material, Poligono, Posicion, ZonasGeoJSON } from "@cauce/contrato";

// ---------- CSV ----------

/** Lee un CSV con comillas (RFC 4180) a filas con nombre de columna. */
export function leerCsv(textoCsv: string): Record<string, string>[] {
  const texto = textoCsv.replace(/^﻿/, "");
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
  if (!cabecera) return [];
  return datos.map((f) => Object.fromEntries(cabecera.map((k, i) => [k.trim(), f[i] ?? ""])));
}

export const texto = (v: string | undefined) => (v ?? "").trim();
export const numero = (v: string | undefined): number | null => (texto(v) === "" ? null : Number(v));
export const entero = (v: string | undefined) => Math.round(numero(v) ?? 0);
export const booleano = (v: string | undefined): boolean | null => (texto(v) === "" ? null : texto(v).toLowerCase() === "true");
export const lista = (v: string | undefined) => texto(v).split(",").map((s) => s.trim()).filter(Boolean);
export const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// ---------- Geometría ----------

export function dentro(punto: Posicion, poligono: Poligono): boolean {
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

// ---------- Inmuebles ----------

/** Columnas sin las que no se puede ubicar ni puntuar un inmueble. */
export const COLUMNAS_OBLIGATORIAS = ["id_inmueble", "latitud", "longitud", "id_zona", "tipo_amenaza", "nivel_amenaza", "barrio", "localidad"];

/** Orden en que se muestran los hallazgos: primero lo que se corrigió, luego lo que se marcó. */
export const ORDEN_HALLAZGOS: Hallazgo["tipo"][] = [
  "fila_invalida",
  "duplicado",
  "coordenadas_invertidas",
  "barrio_inconsistente",
  "vacio_material",
  "vacio_estado",
  "construccion_nueva",
  "sin_visita_tecnica",
];

export interface ResultadoLimpieza {
  inmuebles: Inmueble[];
  hallazgos: Hallazgo[];
  filasLeidas: number;
  /** Columnas obligatorias que no vinieron; si hay alguna, la carga no se puede usar. */
  columnasFaltantes: string[];
}

function moda<T>(valores: T[]): T | undefined {
  const c = new Map<T, number>();
  for (const v of valores) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Limpia las filas de inmuebles: quita filas inválidas y repetidas, corrige coordenadas invertidas, normaliza barrios
 * contra las zonas, imputa vacíos con la moda de la zona y marca construcciones nuevas y predios sin visita técnica.
 * Nada se borra en silencio: cada cambio queda en un hallazgo y en las marcas del inmueble.
 */
export function limpiarInmuebles(filas: Record<string, string>[], zonas: ZonasGeoJSON): ResultadoLimpieza {
  const cabecera = new Set(Object.keys(filas[0] ?? {}));
  const columnasFaltantes = COLUMNAS_OBLIGATORIAS.filter((c) => !cabecera.has(c));
  if (columnasFaltantes.length) return { inmuebles: [], hallazgos: [], filasLeidas: filas.length, columnasFaltantes };

  const barriosOficiales = new Map<string, string>();
  for (const f of zonas.features) for (const b of f.properties.barrios) barriosOficiales.set(clave(b), b);

  const hallazgos = new Map<Hallazgo["tipo"], Hallazgo>();
  const anotar = (tipo: Hallazgo["tipo"], id: string, accion: string) => {
    const h = hallazgos.get(tipo) ?? { tipo, cantidad: 0, ids: [], accion };
    h.cantidad++;
    h.ids.push(id);
    hallazgos.set(tipo, h);
  };

  const vistos = new Set<string>();
  const inmuebles: Inmueble[] = [];
  filas.forEach((r, i) => {
    const id = texto(r.id_inmueble);
    const lat0 = numero(r.latitud);
    const lon0 = numero(r.longitud);
    if (!id || lat0 === null || lon0 === null || Number.isNaN(lat0) || Number.isNaN(lon0)) {
      anotar("fila_invalida", id || `fila ${i + 2}`, "Sin identificador o sin coordenadas: la fila no se usa");
      return;
    }
    if (vistos.has(id)) {
      anotar("duplicado", id, "Fila repetida: se conserva la primera");
      return;
    }
    vistos.add(id);
    const marcas: MarcaCalidad[] = [];

    let [latitud, longitud] = [lat0, lon0];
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
  });

  // Vacíos: moda de la zona, marcada.
  const porZona = new Map<string, Inmueble[]>();
  for (const inm of inmuebles) porZona.set(inm.id_zona, [...(porZona.get(inm.id_zona) ?? []), inm]);
  for (const inm of inmuebles) {
    const vecinos = porZona.get(inm.id_zona) ?? [];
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

  return {
    inmuebles,
    hallazgos: ORDEN_HALLAZGOS.map((t) => hallazgos.get(t)).filter((h): h is Hallazgo => h !== undefined),
    filasLeidas: filas.length,
    columnasFaltantes,
  };
}

// ---------- Historial ----------

/** Campos que no cuentan como cambio de un inmueble entre versiones (los recalcula la limpieza). */
const sinMarcas = ({ marcas: _m, ...resto }: Inmueble) => JSON.stringify(resto);

/** Qué cambió entre dos versiones: inmuebles nuevos, retirados, con datos distintos y construcciones nuevas. */
export function diferenciaCargas(desde: string, antes: Inmueble[], hasta: string, despues: Inmueble[]): DiferenciaCargas {
  const previos = new Map(antes.map((i) => [i.id_inmueble, i]));
  const actuales = new Set(despues.map((i) => i.id_inmueble));
  const inmuebles_nuevos = despues.filter((i) => !previos.has(i.id_inmueble)).map((i) => i.id_inmueble);
  const inmuebles_retirados = antes.filter((i) => !actuales.has(i.id_inmueble)).map((i) => i.id_inmueble);
  const inmuebles_cambiados = despues.filter((i) => previos.has(i.id_inmueble) && sinMarcas(previos.get(i.id_inmueble)!) !== sinMarcas(i)).map((i) => i.id_inmueble);
  const construcciones_nuevas = despues
    .filter((i) => i.marcas.includes("construccion_nueva") && !previos.get(i.id_inmueble)?.marcas.includes("construccion_nueva"))
    .map((i) => i.id_inmueble);
  return { desde, hasta, inmuebles_nuevos, inmuebles_retirados, inmuebles_cambiados, construcciones_nuevas };
}
