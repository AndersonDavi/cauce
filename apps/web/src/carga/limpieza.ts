// Limpieza de una carga de inmuebles (CSV del reto) y su reporte de calidad. La usan el script que genera el mock
// y la vista "Cargar datos" en modo mock. DESECHABLE: cuando POST /cargas del back (issue #2) esté listo, la limpieza
// oficial es la suya y esto queda solo para el modo mock.
// No depende del navegador ni de Node: recibe texto y devuelve datos.
//
// Tolera lo que pasa con archivos reales: columnas con otro nombre (mayúsculas, tildes, espacios, guiones),
// separador ";" (Excel en español), decimales con coma, números o categorías ilegibles. Nada se borra ni se cambia en
// silencio: cada cambio queda en un hallazgo del reporte y en las marcas del inmueble.

import type {
  DiferenciaCargas,
  EstadoEstructural,
  Hallazgo,
  Inmueble,
  MarcaCalidad,
  Material,
  NivelAmenaza,
  Poligono,
  Posicion,
  TipoAmenaza,
  TipoOcupacion,
  Uso,
  ZonasGeoJSON,
} from "@cauce/contrato";

// ---------- Texto y números ----------

export const texto = (v: string | undefined) => (v ?? "").trim();
/** Sin tildes, en minúscula y sin espacios al borde: para comparar lo que escribe la gente. */
export const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** Solo letras y números: "Bloque / Concreto" y "bloque-concreto" quedan iguales. */
const compacta = (s: string) => clave(s).replace(/[^a-z0-9]/g, "");

/**
 * Número tolerante: "12.5", "12,5", "1.200.000" y "1.200,5" (miles con punto). Vacío → null; ilegible → NaN.
 * Un solo grupo de tres tras el punto ("10.924", "-74.838") es decimal, no miles: así vienen las coordenadas.
 */
export function numero(v: string | undefined): number | null {
  let t = texto(v).replace(/\s/g, "");
  if (t === "") return null;
  if (/^-?\d{1,3}(\.\d{3}){2,}(,\d+)?$/.test(t) || /^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",") && !t.includes(".")) t = t.replace(",", ".");
  // Solo cifras con signo y decimales: «1e6», «Infinity» o «0x10» no son datos de un inmueble.
  if (!/^[-+]?\d+(\.\d+)?$/.test(t) && !/^[-+]?\.\d+$/.test(t)) return Number.NaN;
  return Number(t);
}
export const entero = (v: string | undefined) => Math.round(numero(v) ?? 0);
const SI = new Set(["true", "si", "s", "1", "x", "verdadero", "yes"]);
const NO = new Set(["false", "no", "n", "0", "falso"]);
export const booleano = (v: string | undefined): boolean | null => {
  const k = clave(texto(v));
  return SI.has(k) ? true : NO.has(k) ? false : null;
};
export const lista = (v: string | undefined) => texto(v).split(",").map((s) => s.trim()).filter(Boolean);

// ---------- CSV ----------

/** Nombres alternativos que se ven en archivos reales. */
const ALIAS: Record<string, string> = {
  lat: "latitud",
  lon: "longitud",
  lng: "longitud",
  long: "longitud",
  id: "id_inmueble",
  codigo: "id_inmueble",
  anio: "anio_construccion_aprox",
  anio_construccion: "anio_construccion_aprox",
  anio_de_construccion: "anio_construccion_aprox",
  pisos: "num_pisos",
  personas: "num_personas",
  hogares: "num_hogares",
};
/**
 * "ID Inmueble", "id-inmueble" e "Id_Inmueble" son la misma columna. «Año» pierde la tilde de la ñ y queda «ano»: se
 * escribe «anio», como en la plantilla. «Número de pisos», «Nro. pisos» o «N° pisos» quedan como «num_pisos».
 */
export const normalizarColumna = (s: string) => {
  const k = clave(s)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .replace(/(^|_)ano(?=_|$)/g, "$1anio")
    .replace(/^(numero|nro|no|n)_(de_)?/, "num_");
  return ALIAS[k] ?? k;
};

/** Separador de la primera línea: coma, punto y coma (Excel en español) o tabulación. */
function separadorDe(texto: string): string {
  const primera = texto.slice(0, texto.search(/\r?\n/) === -1 ? texto.length : texto.search(/\r?\n/)).replace(/"[^"]*"/g, "");
  const cuenta = (c: string) => primera.split(c).length - 1;
  return [",", ";", "\t"].reduce((a, b) => (cuenta(b) > cuenta(a) ? b : a));
}

/** Lee un CSV con comillas (RFC 4180) a filas con nombre de columna normalizado. */
export function leerCsv(textoCsv: string): Record<string, string>[] {
  const texto = textoCsv.replace(/^﻿/, "");
  const sep = separadorDe(texto);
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
    else if (c === sep) {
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
  const [cabecera, ...datos] = filas.filter((f) => f.some((v) => v.trim() !== ""));
  if (!cabecera) return [];
  return filasConNombre(cabecera, datos);
}

/** Columnas repetidas de cada tabla leída (ver filasConNombre). Se guardan aparte para no cambiar la forma de las filas. */
const repetidasDe = new WeakMap<object, string[]>();

/**
 * Filas con nombre de columna normalizado, a partir de la cabecera y los valores crudos (de un CSV o de la hoja de un
 * XLSX). Si dos columnas quedan con el mismo nombre («Latitud» dos veces, o «lat» y «latitud»), de cada fila se toma el
 * primer valor no vacío y la limpieza lo avisa con un hallazgo (columnasRepetidas).
 */
export function filasConNombre(cabecera: string[], datos: string[][]): Record<string, string>[] {
  const nombres = cabecera.map(normalizarColumna);
  const repetidas = [...new Set(nombres.filter((n, i) => n !== "" && nombres.indexOf(n) !== i))];
  const filas = datos.map((f) => {
    const fila = new Map<string, string>();
    nombres.forEach((k, i) => {
      const v = f[i] ?? "";
      if (!fila.has(k) || (fila.get(k)!.trim() === "" && v.trim() !== "")) fila.set(k, v);
    });
    return Object.fromEntries(fila);
  });
  if (repetidas.length) repetidasDe.set(filas, repetidas);
  return filas;
}

/** Columnas que vinieron más de una vez en la tabla de donde salieron estas filas. */
export const columnasRepetidas = (filas: Record<string, string>[]): string[] => repetidasDe.get(filas) ?? [];

export const ACCION_COLUMNA_REPETIDA =
  "Columna que viene más de una vez (o con dos nombres que quieren decir lo mismo, como «lat» y «latitud»): de cada fila se toma el primer valor que no esté vacío. Revisa el archivo y deja una sola";

/** Lo que dice el reporte de un archivo que no trae filas de datos. */
export const SIN_FILAS = "El archivo no tiene filas de datos: está vacío o solo trae la cabecera";
/** Hallazgo de un archivo sin filas: la versión no queda lista (no hay registros válidos). */
export const hallazgoSinFilas = (): Hallazgo => ({ tipo: "fila_invalida", cantidad: 0, ids: [], accion: `${SIN_FILAS}. No se usó` });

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

/**
 * Área del territorio: la caja de todas las zonas cargadas más un margen de ~25 km. No hay ciudad fija: con las zonas de
 * otro municipio, la validación de coordenadas se mueve con ellas.
 */
export function areaTerritorio(zonas: ZonasGeoJSON, margenGrados = 0.25) {
  let [oeste, sur, este, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of zonas.features) {
    const g = f.geometry;
    const puntos: Posicion[] = g.type === "Polygon" ? g.coordinates.flat() : g.type === "LineString" ? g.coordinates : [];
    for (const [x, y] of puntos) {
      oeste = Math.min(oeste, x);
      este = Math.max(este, x);
      sur = Math.min(sur, y);
      norte = Math.max(norte, y);
    }
  }
  // Sin geometrías no hay territorio que validar: se acepta cualquier coordenada válida del planeta.
  if (oeste === Infinity) return { lat: [-90, 90], lon: [-180, 180] } as const;
  return { lat: [sur - margenGrados, norte + margenGrados], lon: [oeste - margenGrados, este + margenGrados] } as const;
}

// ---------- Columnas y valores permitidos ----------

/** Columnas del archivo de inmuebles, en el orden del reto (diccionario de datos). */
export const COLUMNAS_INMUEBLES = [
  "id_inmueble", "codigo_predial", "direccion_aprox", "barrio", "localidad", "latitud", "longitud", "id_zona", "tipo_amenaza",
  "fuente_amenaza", "nivel_amenaza", "distancia_cauce_m", "distancia_vegetacion_m", "pendiente_terreno_pct", "uso", "estrato",
  "tipo_ocupacion", "material_predominante", "num_pisos", "anio_construccion_aprox", "estado_estructural", "area_construida_m2",
  "tiene_alcantarillado", "tiene_muro_contencion", "eventos_previos", "fecha_ultimo_evento", "num_hogares", "num_personas",
  "menores_5", "adultos_mayores", "personas_discapacidad", "avaluo_catastral_cop", "fecha_ultima_visita",
] as const;

/** Columnas sin las que no se puede ubicar ni puntuar un inmueble. */
export const COLUMNAS_OBLIGATORIAS = ["id_inmueble", "latitud", "longitud", "id_zona", "barrio", "localidad"];
/** Columnas que pesan en el riesgo: si no vienen, el archivo se usa, pero el reporte lo dice. */
const COLUMNAS_QUE_PESAN = [
  "num_personas",
  "menores_5",
  "adultos_mayores",
  "personas_discapacidad",
  "material_predominante",
  "estado_estructural",
  "tipo_ocupacion",
  "anio_construccion_aprox",
  "eventos_previos",
];
/**
 * Rango creíble de cada número entero. Fuera de él (1.000.000 personas, 500 pisos, estrato 9, año 3025) el valor se
 * trata como ilegible: se imputa con la zona y queda marcado. El vacío sigue contando como 0, salvo en personas.
 */
const RANGO: Record<"estrato" | "num_pisos" | "num_hogares" | "num_personas" | "menores_5" | "adultos_mayores" | "personas_discapacidad" | "eventos_previos" | "area_construida_m2" | "anio_construccion_aprox", [number, number]> = {
  estrato: [0, 6],
  num_pisos: [0, 60],
  num_hogares: [0, 30],
  num_personas: [0, 100],
  menores_5: [0, 100],
  adultos_mayores: [0, 100],
  personas_discapacidad: [0, 100],
  eventos_previos: [0, 50],
  area_construida_m2: [0, 50_000],
  anio_construccion_aprox: [1800, new Date().getFullYear()],
};

/** Plantilla para descargar: la cabecera del reto y una fila de ejemplo. */
export function plantillaCsv(): string {
  const ejemplo = [
    "INM-01001", "", "Calle 10 # 5-20", "La Playa", "Localidad Riomar", "11.0123", "-74.8123", "ZI-01", "inundacion",
    "Desbordamiento de cauce", "alta", "40", "", "3.5", "Residencial", "1", "Informal", "Madera", "1", "2015", "Regular", "48",
    "False", "", "1", "2024-10-03", "1", "4", "1", "0", "0", "", "",
  ];
  return `${COLUMNAS_INMUEBLES.join(",")}\n${ejemplo.join(",")}\n`;
}

/** Busca un valor permitido sin importar mayúsculas, tildes ni signos; también por sinónimos. */
export function categoria<T extends string>(v: string | undefined, permitidos: readonly T[], sinonimos: Record<string, T> = {}): T | null {
  const k = compacta(texto(v));
  if (!k) return null;
  return permitidos.find((p) => compacta(p) === k) ?? Object.entries(sinonimos).find(([s]) => k.includes(s))?.[1] ?? null;
}
const TIPOS: TipoAmenaza[] = ["inundacion", "deslizamiento", "incendio_forestal"];
const SINONIMOS_TIPO: Record<string, TipoAmenaza> = { inund: "inundacion", desliz: "deslizamiento", remocion: "deslizamiento", incend: "incendio_forestal", vegetal: "incendio_forestal" };
const NIVELES: NivelAmenaza[] = ["alta", "media", "baja"];
const SINONIMOS_NIVEL: Record<string, NivelAmenaza> = { alto: "alta", medio: "media", bajo: "baja" };
const USOS: Uso[] = ["Residencial", "Mixto", "Comercial"];
const OCUPACIONES: TipoOcupacion[] = ["Formal", "Informal"];
const MATERIALES: Material[] = ["Bloque/concreto", "Bahareque", "Madera", "Materiales recuperados", "Mixto"];
const SINONIMOS_MATERIAL: Record<string, Material> = { bloque: "Bloque/concreto", concreto: "Bloque/concreto", ladrillo: "Bloque/concreto", recuperad: "Materiales recuperados" };
const ESTADOS: EstadoEstructural[] = ["Bueno", "Regular", "Malo"];

/** Orden en que se muestran los hallazgos: primero lo que se corrigió, luego lo que se marcó. */
export const ORDEN_HALLAZGOS: Hallazgo["tipo"][] = [
  "columna_ausente",
  "columna_repetida",
  "fila_invalida",
  "duplicado",
  "coordenadas_invertidas",
  "barrio_inconsistente",
  "valor_corregido",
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

export function moda<T>(valores: T[]): T | undefined {
  const c = new Map<T, number>();
  for (const v of valores) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}
export function mediana(valores: number[]): number | undefined {
  if (!valores.length) return undefined;
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return Math.round(o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2);
}
export const llenos = (r: Record<string, string>) => Object.values(r).filter((v) => v.trim() !== "").length;

// ---------- Limpieza ----------

/**
 * Limpia las filas de inmuebles:
 * - quita filas sin identificador, sin coordenadas legibles, fuera del territorio de las zonas o de una zona que no existe;
 * - de las filas repetidas conserva una (la más completa si traen datos distintos);
 * - corrige coordenadas invertidas y normaliza barrios contra las zonas;
 * - números o categorías ilegibles: se imputan (moda o mediana de la zona; el nivel de amenaza, por su polígono);
 * - vacíos de material y estado: moda de la zona;
 * - marca construcciones nuevas y predios sin visita técnica.
 */
export function limpiarInmuebles(filas: Record<string, string>[], zonas: ZonasGeoJSON): ResultadoLimpieza {
  // Sin filas no se sabe qué columnas traía: decir que faltan las obligatorias confundiría.
  if (!filas.length) return { inmuebles: [], hallazgos: [hallazgoSinFilas()], filasLeidas: 0, columnasFaltantes: [] };
  const cabecera = new Set(Object.keys(filas[0] ?? {}));
  const columnasFaltantes = COLUMNAS_OBLIGATORIAS.filter((c) => !cabecera.has(c));
  if (columnasFaltantes.length) return { inmuebles: [], hallazgos: [], filasLeidas: filas.length, columnasFaltantes };
  const ausentes = COLUMNAS_QUE_PESAN.filter((c) => !cabecera.has(c));
  const area = areaTerritorio(zonas);
  const enCiudad = (lat: number, lon: number) => lat >= area.lat[0] && lat <= area.lat[1] && lon >= area.lon[0] && lon <= area.lon[1];

  const barriosOficiales = new Map<string, string>();
  for (const f of zonas.features) for (const b of f.properties.barrios) barriosOficiales.set(clave(b), b);
  const zona = new Map<string, { tipo: TipoAmenaza; fuente: string; alta?: Poligono; media?: Poligono }>();
  for (const f of zonas.features) {
    const p = f.properties;
    const z = zona.get(p.id_zona) ?? { tipo: p.tipo_amenaza, fuente: p.fuente };
    if (p.elemento === "zona" && f.geometry.type === "Polygon" && p.nivel_amenaza) z[p.nivel_amenaza] = f.geometry;
    zona.set(p.id_zona, z);
  }

  const hallazgos = new Map<Hallazgo["tipo"], Hallazgo>();
  const anotar = (tipo: Hallazgo["tipo"], id: string, accion: string) => {
    const h = hallazgos.get(tipo) ?? { tipo, cantidad: 0, ids: [], accion };
    h.cantidad++;
    h.ids.push(id);
    hallazgos.set(tipo, h);
  };

  for (const c of ausentes) anotar("columna_ausente", c, "Columna que pesa en el riesgo y no vino en el archivo: esas variables no suman al puntaje. Revisa la plantilla");
  for (const c of columnasRepetidas(filas)) anotar("columna_repetida", c, ACCION_COLUMNA_REPETIDA);

  // Filas repetidas: se agrupan por id antes de leerlas, para quedarse con la más completa.
  const elegidas = new Map<string, { fila: Record<string, string>; numero: number }>();
  filas.forEach((r, i) => {
    const id = texto(r.id_inmueble);
    if (!id) {
      anotar("fila_invalida", `fila ${i + 2}`, "Fila sin identificador, sin coordenadas legibles, fuera del territorio de las zonas o de una zona que no existe: no se usa");
      return;
    }
    const previa = elegidas.get(id);
    if (!previa) elegidas.set(id, { fila: r, numero: i + 2 });
    else {
      anotar("duplicado", id, "Fila repetida: se conserva una (si traen datos distintos, la más completa)");
      if (llenos(r) > llenos(previa.fila)) elegidas.set(id, { fila: r, numero: i + 2 });
    }
  });

  // Valores ilegibles que se imputan al final con lo más común de la zona.
  type Pendiente = { inm: Inmueble; campo: "uso" | "tipo_ocupacion" | "estrato" | "num_pisos" | "num_hogares" | "num_personas" | "menores_5" | "adultos_mayores" | "personas_discapacidad" | "eventos_previos" | "area_construida_m2" | "anio_construccion_aprox" };
  const pendientes: Pendiente[] = [];

  const inmuebles: Inmueble[] = [];
  for (const [id, { fila: r }] of elegidas) {
    const invalida = () => anotar("fila_invalida", id, "Fila sin identificador, sin coordenadas legibles, fuera del territorio de las zonas o de una zona que no existe: no se usa");
    const marcas: MarcaCalidad[] = [];
    let corregido = false;

    // Coordenadas: legibles, en la ciudad; si vienen volteadas, se voltean.
    let latitud = numero(r.latitud);
    let longitud = numero(r.longitud);
    if (latitud === null || longitud === null || Number.isNaN(latitud) || Number.isNaN(longitud)) {
      invalida();
      continue;
    }
    if (!enCiudad(latitud, longitud) && enCiudad(longitud, latitud)) {
      [latitud, longitud] = [longitud, latitud];
      marcas.push("coordenadas_invertidas_corregidas");
      anotar("coordenadas_invertidas", id, "Latitud y longitud intercambiadas");
    }
    const id_zona = texto(r.id_zona).toUpperCase();
    const z = zona.get(id_zona);
    if (!enCiudad(latitud, longitud) || !z) {
      invalida();
      continue;
    }

    const barrioCrudo = texto(r.barrio);
    const barrio = barriosOficiales.get(clave(barrioCrudo)) ?? barrioCrudo;
    if (barrio !== barrioCrudo) {
      marcas.push("barrio_normalizado");
      anotar("barrio_inconsistente", id, "Nombre del barrio normalizado según las zonas");
    }

    // Amenaza: el tipo sale de la zona si no se reconoce; el nivel, de en qué polígono cae el punto.
    let tipo_amenaza = categoria(r.tipo_amenaza, TIPOS, SINONIMOS_TIPO);
    if (!tipo_amenaza) {
      tipo_amenaza = z.tipo;
      corregido = true;
    }
    let nivel_amenaza = categoria(r.nivel_amenaza, NIVELES, SINONIMOS_NIVEL);
    if (!nivel_amenaza) {
      const p: Posicion = [longitud, latitud];
      nivel_amenaza = z.alta && dentro(p, z.alta) ? "alta" : z.media && dentro(p, z.media) ? "media" : "baja";
      corregido = true;
    }

    // Números: vacío → null donde el dato es opcional; ilegible → null (opcional) o imputado (obligatorio).
    // Distancias, pendiente y avalúo no pueden ser negativos; una pendiente de más de 300 % no es un terreno.
    const opcional = (campo: string, maximo = Number.POSITIVE_INFINITY) => {
      const v = numero(r[campo]);
      if (v !== null && (Number.isNaN(v) || v < 0 || v > maximo)) {
        corregido = true;
        return null;
      }
      return v;
    };
    const inm: Inmueble = {
      id_inmueble: id,
      codigo_predial: texto(r.codigo_predial) || null,
      direccion_aprox: texto(r.direccion_aprox),
      barrio,
      localidad: texto(r.localidad),
      latitud,
      longitud,
      id_zona,
      tipo_amenaza,
      fuente_amenaza: texto(r.fuente_amenaza) || z.fuente || "",
      nivel_amenaza,
      distancia_cauce_m: opcional("distancia_cauce_m"),
      distancia_vegetacion_m: opcional("distancia_vegetacion_m"),
      pendiente_terreno_pct: opcional("pendiente_terreno_pct", 300),
      uso: categoria(r.uso, USOS) ?? "Residencial",
      estrato: 0,
      tipo_ocupacion: categoria(r.tipo_ocupacion, OCUPACIONES) ?? "Formal",
      material_predominante: categoria(r.material_predominante, MATERIALES, SINONIMOS_MATERIAL),
      num_pisos: 0,
      anio_construccion_aprox: 0,
      estado_estructural: categoria(r.estado_estructural, ESTADOS),
      area_construida_m2: 0,
      tiene_alcantarillado: booleano(r.tiene_alcantarillado) ?? false,
      tiene_muro_contencion: booleano(r.tiene_muro_contencion),
      eventos_previos: 0,
      fecha_ultimo_evento: texto(r.fecha_ultimo_evento) || null,
      num_hogares: 0,
      num_personas: 0,
      menores_5: 0,
      adultos_mayores: 0,
      personas_discapacidad: 0,
      avaluo_catastral_cop: opcional("avaluo_catastral_cop"),
      fecha_ultima_visita: texto(r.fecha_ultima_visita) || null,
      marcas,
    };
    // Uso y ocupación: si vienen pero no se reconocen, se imputan.
    if (texto(r.uso) && !categoria(r.uso, USOS)) pendientes.push({ inm, campo: "uso" });
    if (texto(r.tipo_ocupacion) && !categoria(r.tipo_ocupacion, OCUPACIONES)) pendientes.push({ inm, campo: "tipo_ocupacion" });
    // Enteros: vacío cuenta como 0 (así viene el reto); ilegible o fuera de rango se imputa. Personas vacío no es 0:
    // un 0 deja la casa como deshabitada y le baja el riesgo; si la columna vino, el vacío (o un error de Excel) se imputa.
    for (const campo of ["estrato", "num_pisos", "num_hogares", "num_personas", "menores_5", "adultos_mayores", "personas_discapacidad", "eventos_previos", "area_construida_m2", "anio_construccion_aprox"] as const) {
      const v = numero(r[campo]);
      const [minimo, maximo] = RANGO[campo];
      if (v === null && campo === "num_personas" && cabecera.has(campo)) pendientes.push({ inm, campo });
      else if (v !== null && (Number.isNaN(v) || v < minimo || v > maximo)) pendientes.push({ inm, campo });
      else inm[campo] = Math.round(v ?? 0);
    }
    if (corregido) {
      marcas.push("valor_corregido");
      anotar("valor_corregido", id, "Número ilegible o fuera de rango, o categoría que no existe: se usa lo más común de la zona (el nivel de amenaza, según el polígono donde cae)");
    }
    inmuebles.push(inm);
  }

  // Imputación con la zona (moda para categorías, mediana para números).
  const porZona = new Map<string, Inmueble[]>();
  for (const inm of inmuebles) porZona.set(inm.id_zona, [...(porZona.get(inm.id_zona) ?? []), inm]);
  const conPendiente = new Set(pendientes.map((p) => `${p.inm.id_inmueble}|${p.campo}`));
  for (const { inm, campo } of pendientes) {
    const vecinos = (porZona.get(inm.id_zona) ?? []).filter((o) => !conPendiente.has(`${o.id_inmueble}|${campo}`));
    if (campo === "uso" || campo === "tipo_ocupacion") (inm as unknown as Record<string, unknown>)[campo] = moda(vecinos.map((o) => o[campo])) ?? inm[campo];
    else inm[campo] = mediana(vecinos.map((o) => o[campo])) ?? 0;
    if (!inm.marcas.includes("valor_corregido")) {
      inm.marcas.push("valor_corregido");
      anotar("valor_corregido", inm.id_inmueble, "Número ilegible o fuera de rango, o categoría que no existe: se usa lo más común de la zona (el nivel de amenaza, según el polígono donde cae)");
    }
  }

  // Marcas que dependen del año ya imputado.
  for (const inm of inmuebles) {
    if (inm.anio_construccion_aprox === 2026) {
      inm.marcas.push("construccion_nueva");
      anotar("construccion_nueva", inm.id_inmueble, "Construcción nueva en zona de amenaza: pasa a vigilar y controlar la ocupación");
    }
    if (!inm.fecha_ultima_visita) {
      inm.marcas.push("sin_visita_tecnica");
      anotar("sin_visita_tecnica", inm.id_inmueble, "Nunca visitado por Gestión del Riesgo");
    }
  }

  // Vacíos (o valores que no existen) de material y estado: moda de la zona, marcada.
  for (const inm of inmuebles) {
    const vecinos = porZona.get(inm.id_zona) ?? [];
    if (inm.material_predominante === null) {
      inm.material_predominante = moda(vecinos.map((o) => o.material_predominante).filter((v): v is Material => v !== null)) ?? null;
      inm.marcas.push("material_imputado");
      anotar("vacio_material", inm.id_inmueble, "Sin dato (o no reconocido): se usa el material más común de la zona");
    }
    if (inm.estado_estructural === null) {
      inm.estado_estructural = moda(vecinos.map((o) => o.estado_estructural).filter((v): v is EstadoEstructural => v !== null)) ?? null;
      inm.marcas.push("estado_imputado");
      anotar("vacio_estado", inm.id_inmueble, "Sin dato (o no reconocido): se usa el estado más común de la zona");
    }
  }

  return {
    inmuebles,
    hallazgos: ORDEN_HALLAZGOS.map((t) => hallazgos.get(t)).filter((h): h is Hallazgo => h !== undefined),
    filasLeidas: filas.length,
    columnasFaltantes,
  };
}

// ---------- Versiones ----------

/** "Solo cambios": la versión vigente con los inmuebles del archivo agregados o reemplazados (no retira ninguno). */
export function fusionarCambios(vigentes: Inmueble[], cambios: Inmueble[]): Inmueble[] {
  const porId = new Map(vigentes.map((i) => [i.id_inmueble, i]));
  for (const i of cambios) porId.set(i.id_inmueble, i);
  return [...porId.values()];
}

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
