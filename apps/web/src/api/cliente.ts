// Única puerta del front a los datos. VITE_API=mock lee apps/web/public/mock; VITE_API=real llama a /api/v1.
// Las pantallas no saben de dónde vienen los datos.

import {
  PREFIJO_API,
  type Carga,
  type ConjuntoDatos,
  type CostoReferencia,
  type DesafioSegundoFactor,
  type EstacionLluvia,
  type EventoHistorico,
  type Hogar,
  type Inmueble,
  type InmuebleMapa,
  type InmueblesGeoJSON,
  type LecturaLluvia,
  type ParametrosModelo,
  type PeticionSimulacion,
  type RespuestaIngreso,
  type ResultadoInmueble,
  type Sesion,
  type Simulacion,
  type ZonasGeoJSON,
  PARAMETROS_POR_DEFECTO,
  sinPersonas,
} from "@cauce/contrato";
import { calcularIndicadores, calcularRiesgo, EFECTOS_POR_DEFECTO, generarPlan, reponderar } from "@cauce/motor";
import { leerCsv, limpiarInmuebles } from "../carga/limpieza";
import { CLAVE, fusionarPor, limpiarCostos, limpiarEventos, limpiarHogares, limpiarZonas, revisarRetiro } from "../carga/conjuntos";

export const MODO: "mock" | "real" = import.meta.env.VITE_API === "real" ? "real" : "mock";

export interface DatosApp {
  zonas: ZonasGeoJSON;
  /** Sin datos de las personas de cada inmueble: la API no los manda (los totales llegan por /simulacion). */
  inmuebles: InmuebleMapa[];
  eventos: EventoHistorico[];
  costos: CostoReferencia[];
  estaciones: EstacionLluvia[];
  lluvia: LecturaLluvia[];
  carga: Carga;
  /** Con la API: todas las cargas (cada una de un conjunto). Con los datos de ejemplo no viene. */
  cargas?: Carga[];
  /** Resultados oficiales de la carga. El front solo los repondera o simula. */
  resultadosBase: ResultadoInmueble[];
  /** Con la API: los pesos y cortes guardados por planeación (con ellos salen /resultados, las fichas y los planes). */
  parametros?: ParametrosModelo;
}

async function json<T>(url: string): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(cuerpo?.error ?? `${r.status} al pedir ${url}`);
  }
  return (await r.json()) as T;
}

/**
 * Guardia de sesión (modo real): si la API responde 401 a una llamada que llevaba token (venció, o la API se reinició),
 * se avisa una vez para volver al ingreso. Envuelve fetch en un solo lugar en vez de revisarlo en cada llamada.
 */
export function vigilarSesion(alVencer: () => void): () => void {
  if (MODO !== "real") return () => {};
  const original = window.fetch;
  window.fetch = async (entrada, init) => {
    const r = await original(entrada, init);
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    if (r.status === 401 && url.includes(PREFIJO_API) && !url.includes("/auth/login") && localStorage.getItem("cauce.token")) alVencer();
    return r;
  };
  return () => {
    window.fetch = original;
  };
}

/**
 * Ingreso con la API (modo real): POST /auth/login. Guarda el token de sesión que usan las demás llamadas y devuelve el
 * rol que dice el servidor (no el que se elige en el formulario).
 */
/** Rol de una cuenta con clave (no la consulta pública). */
export type RolCuenta = "planeacion" | "campo" | "admin_datos" | "superadmin";

/** Lo que deja el ingreso: la sesión abierta, o el desafío de la verificación en dos pasos (superadministrador). */
export type ResultadoIngreso = { usuario: string; rol: RolCuenta } | { desafio: DesafioSegundoFactor };

export async function ingresar(usuario: string, clave: string): Promise<ResultadoIngreso> {
  const r = await fetch(`${PREFIJO_API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuario: usuario.trim(), clave }),
  });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(r.status === 401 ? "Usuario o contraseña incorrectos." : (cuerpo?.error ?? `${r.status} al ingresar`));
  }
  const d = (await r.json()) as RespuestaIngreso;
  if ("segundo_factor" in d) return { desafio: d };
  localStorage.setItem("cauce.token", d.token);
  return { usuario: usuario.trim(), rol: d.usuario.rol };
}

/** Verificación en dos pasos: termina el ingreso con el código de la app (y, la primera vez, la clave definitiva). */
async function segundoFactor(ruta: string, cuerpo: object, usuario: string): Promise<{ usuario: string; rol: RolCuenta }> {
  const r = await fetch(`${PREFIJO_API}${ruta}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(r.status === 429 ? "Demasiados intentos: espera un momento y vuelve a intentar." : (e?.error ?? `${r.status} al verificar`));
  }
  const s = (await r.json()) as Sesion;
  localStorage.setItem("cauce.token", s.token);
  return { usuario: usuario.trim(), rol: s.usuario.rol };
}
export const configurarSegundoFactor = (desafio: string, codigo: string, nueva: string, usuario: string) =>
  segundoFactor("/auth/segundo-factor/configurar", { desafio, codigo, nueva }, usuario);
export const verificarSegundoFactor = (desafio: string, codigo: string, usuario: string) => segundoFactor("/auth/segundo-factor", { desafio, codigo }, usuario);

/**
 * Solo mock: el navegador hace de servidor y guarda aparte lo que la API real nunca manda (los hogares y los inmuebles
 * con sus personas) para puntuar, sacar los indicadores y simular el plan. Las pantallas no los ven: `DatosApp` solo
 * lleva los inmuebles sin personas, igual que con la API.
 */
let hogaresMock: Hogar[] = [];
let inmueblesMock: Inmueble[] = [];

async function cargarMock(): Promise<DatosApp> {
  const base = `${import.meta.env.BASE_URL}mock/`;
  const [zonas, inmuebles, hogares, eventos, costos, estaciones, lluvia, carga] = await Promise.all([
    json<ZonasGeoJSON>(`${base}zonas.json`),
    json<Inmueble[]>(`${base}inmuebles.json`),
    json<Hogar[]>(`${base}hogares.json`),
    json<EventoHistorico[]>(`${base}eventos.json`),
    json<CostoReferencia[]>(`${base}costos.json`),
    json<EstacionLluvia[]>(`${base}estaciones.json`),
    json<LecturaLluvia[]>(`${base}lluvia.json`),
    json<Carga>(`${base}carga.json`),
  ]);
  // Solo en mock el navegador calcula con los hogares y las personas, haciendo de servidor. En real nunca los recibe.
  hogaresMock = hogares;
  inmueblesMock = inmuebles;
  const resultadosBase = calcularRiesgo({ inmuebles, hogares, zonas, eventos }, PARAMETROS_POR_DEFECTO);
  return { zonas, inmuebles: inmuebles.map(sinPersonas), eventos, costos, estaciones, lluvia, carga, resultadosBase };
}

async function cargarReal(): Promise<DatosApp> {
  const api = (ruta: string) => `${PREFIJO_API}${ruta}`;
  const [zonas, inmueblesGeo, eventos, costos, estaciones, lluvia, cargas, resultadosBase, parametros] = await Promise.all([
    json<ZonasGeoJSON>(api("/zonas")),
    json<InmueblesGeoJSON>(api("/inmuebles")),
    json<EventoHistorico[]>(api("/eventos")),
    json<CostoReferencia[]>(api("/costos")),
    json<EstacionLluvia[]>(api("/lluvia/estaciones")),
    json<LecturaLluvia[]>(api("/lluvia")),
    json<Carga[]>(api("/cargas")),
    json<ResultadoInmueble[]>(api("/resultados")),
    json<ParametrosModelo>(api("/modelo/parametros")),
  ]);
  // Cada carga es de un conjunto: la de la cabecera es la de inmuebles (no la última, que puede ser de costos).
  const listas = cargas.filter((c) => c.estado === "lista");
  const carga = listas.filter((c) => c.conjunto === "inmuebles").at(-1) ?? listas.at(-1);
  if (!carga) throw new Error("Todavía no hay una carga de datos lista");
  return { zonas, inmuebles: inmueblesGeo.features.map((f) => f.properties), eventos, costos, estaciones, lluvia, carga, cargas, resultadosBase, parametros };
}

export const cargarDatos = (): Promise<DatosApp> => (MODO === "real" ? cargarReal() : cargarMock());

// ---------- Cargas ----------

/** Lo que trae cada conjunto de datos. */
export interface DatosConjunto {
  inmuebles: Inmueble[];
  hogares: Hogar[];
  zonas: ZonasGeoJSON;
  eventos: EventoHistorico[];
  costos: CostoReferencia[];
}

/** Una versión de un conjunto. En mock trae también sus datos, para comparar versiones y poder usarla. */
export type VersionCarga = { [C in ConjuntoDatos]: { conjunto: C; carga: Carga; datos: DatosConjunto[C] | null } }[ConjuntoDatos];

/**
 * Cómo se toma un archivo:
 * - "completo": es el conjunto entero; lo que no venga se considera retirado.
 * - "cambios": solo trae registros nuevos o corregidos; se mezclan con la versión vigente y no se retira ninguno.
 */
export type ModoCarga = "completo" | "cambios";

/** Solo mock: hogares e inmuebles completos vigentes (el navegador hace de servidor). */
export const hogaresVigentesMock = () => hogaresMock;
export const usarHogaresMock = (h: Hogar[]) => {
  hogaresMock = h;
};
export const inmueblesVigentesMock = () => inmueblesMock;
export const usarInmueblesMock = (i: Inmueble[]) => {
  inmueblesMock = i;
};

/**
 * Indicadores, plan y después con los pesos, cortes, presupuesto y filtros que se estén probando. Con la API los
 * calcula el servidor (POST /simulacion), porque necesitan las personas de cada inmueble y esas no salen de la API.
 * En mock los calcula el navegador con los datos completos que guarda aparte, igual que lo haría el servidor.
 */
export async function simular(peticion: PeticionSimulacion, datos: DatosApp, senal?: AbortSignal): Promise<Simulacion> {
  if (MODO === "real") {
    const token = localStorage.getItem("cauce.token");
    const r = await fetch(`${PREFIJO_API}/simulacion`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(peticion),
      signal: senal,
    });
    if (!r.ok) {
      const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new Error(cuerpo?.error ?? `${r.status} al simular`);
    }
    return (await r.json()) as Simulacion;
  }
  return simularMock(peticion, datos);
}

function simularMock(peticion: PeticionSimulacion, datos: DatosApp): Simulacion {
  const { modelo, presupuesto_cop, filtros = {} } = peticion;
  const antes = reponderar(datos.resultadosBase, modelo);
  const completos = { inmuebles: inmueblesMock, zonas: datos.zonas, costos: datos.costos };
  const porId = new Map(inmueblesMock.map((i) => [i.id_inmueble, i]));
  const pasa = (r: ResultadoInmueble) => {
    const i = porId.get(r.id_inmueble);
    return (
      !!i &&
      (!filtros.localidad || i.localidad === filtros.localidad) &&
      (!filtros.barrio || i.barrio === filtros.barrio) &&
      (!filtros.id_zona || i.id_zona === filtros.id_zona) &&
      (!filtros.tipo_amenaza || i.tipo_amenaza === filtros.tipo_amenaza) &&
      (!filtros.nivel || r.nivel === filtros.nivel)
    );
  };
  const parametros = { presupuesto_cop, modelo, efectos: EFECTOS_POR_DEFECTO };
  const ids = { id_plan: "simulacion", id_carga: datos.carga.id_carga, autor: "planeacion", fecha: new Date().toISOString() };
  const { plan, despues } = generarPlan(completos, parametros, ids, antes);
  const costo_total_cop = generarPlan(completos, { ...parametros, presupuesto_cop: Number.MAX_SAFE_INTEGER }, ids, antes).plan.meta.costo_total_cop;
  return { indicadores: calcularIndicadores(completos, antes.filter(pasa), { conFiltros: Object.values(filtros).some(Boolean) }), plan, despues, costo_total_cop };
}

/** Historial de cargas: en real lo da el servidor; en mock vive en la sesión del navegador. */
export async function listarCargas(): Promise<Carga[]> {
  return json<Carga[]>(`${PREFIJO_API}/cargas`);
}

/** Limpia el archivo según su conjunto (mock) y mezcla con lo vigente si es "solo cambios". */
async function limpiarArchivo(conjunto: ConjuntoDatos, archivo: File, modo: ModoCarga, vigentes: DatosConjunto) {
  const texto = await archivo.text();
  const mezclar = <T,>(nuevos: T[], actuales: T[], clave: (x: T) => string) => (modo === "cambios" && nuevos.length ? fusionarPor(actuales, nuevos, clave) : nuevos);
  switch (conjunto) {
    case "inmuebles": {
      const l = limpiarInmuebles(leerCsv(texto), vigentes.zonas);
      return { ...l, validos: l.inmuebles.length, version: { conjunto, datos: mezclar(l.inmuebles, vigentes.inmuebles, CLAVE.inmuebles) } as const };
    }
    case "hogares": {
      const l = limpiarHogares(leerCsv(texto), vigentes.inmuebles);
      return { ...l, version: { conjunto, datos: mezclar(l.datos, vigentes.hogares, CLAVE.hogares) } as const };
    }
    case "zonas": {
      const l = limpiarZonas(texto);
      const features = mezclar(l.datos.features, vigentes.zonas.features, CLAVE.zonas);
      return { ...l, version: { conjunto, datos: { type: "FeatureCollection", features } as ZonasGeoJSON } as const };
    }
    case "eventos": {
      const l = limpiarEventos(leerCsv(texto), vigentes.zonas);
      return { ...l, version: { conjunto, datos: mezclar(l.datos, vigentes.eventos, CLAVE.eventos) } as const };
    }
    case "costos": {
      const l = limpiarCostos(leerCsv(texto));
      return { ...l, version: { conjunto, datos: mezclar(l.datos, vigentes.costos, CLAVE.costos) } as const };
    }
  }
}

/** Registros de una versión (para mostrar y para la carga). */
export function registrosDe(v: VersionCarga): number {
  if (v.conjunto === "zonas") return v.datos?.features.length ?? 0;
  return v.datos?.length ?? 0;
}

/**
 * Clave olvidada, paso 1: POST /auth/recuperar. La API manda un código de 6 dígitos al correo de la cuenta y responde
 * 204 exista o no (para no revelar qué correos tienen cuenta), así que aquí no hay "correo no encontrado".
 */
export async function pedirCodigo(correo: string): Promise<void> {
  const r = await fetch(`${PREFIJO_API}/auth/recuperar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ correo: correo.trim() }) });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(r.status === 429 ? "Pediste demasiados códigos. Espera unos minutos y vuelve a intentar." : (cuerpo?.error ?? `${r.status} al pedir el código`));
  }
}

/** Clave olvidada, paso 2: POST /auth/recuperar/confirmar. Cambia la clave y abre la sesión, como el ingreso. */
export async function confirmarCodigo(correo: string, codigo: string, nueva: string): Promise<{ usuario: string; rol: RolCuenta }> {
  const r = await fetch(`${PREFIJO_API}/auth/recuperar/confirmar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ correo: correo.trim(), codigo: codigo.trim(), nueva }),
  });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(cuerpo?.error ?? `${r.status} al cambiar la clave`);
  }
  const d = (await r.json()) as { token: string; usuario: { rol: RolCuenta; correo?: string } };
  localStorage.setItem("cauce.token", d.token);
  return { usuario: correo.trim(), rol: d.usuario.rol };
}

/**
 * Vuelve a una versión anterior de un conjunto (POST /cargas/:id/usar, issue #54). Mientras la API no tenga la ruta
 * (404) se dice claro, en vez de cambiar solo la etiqueta de la versión.
 */
export async function activarCarga(id_carga: string): Promise<void> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}/cargas/${encodeURIComponent(id_carga)}/usar`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (r.status === 404) throw new Error("Volver a una versión anterior todavía no está disponible con la API: la vigente es siempre la última que se subió.");
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(cuerpo?.error ?? `${r.status} al usar ${id_carga}`);
  }
}

/**
 * Sube un archivo de un conjunto. En real va a POST /cargas (con `conjunto` y `modo`) y el servidor limpia y puntúa.
 * En mock la limpieza corre en el navegador con el mismo código que generó los datos de ejemplo.
 */
export async function subirCarga(
  conjunto: ConjuntoDatos,
  archivo: File,
  modo: ModoCarga,
  vigentes: DatosConjunto,
  usuario: string,
  numeroCarga: number,
  /** En modo completo, confirma que el archivo es el conjunto entero aunque retire más del 20 % de lo vigente. */
  confirmarRetiro = false,
): Promise<VersionCarga> {
  if (MODO === "real") {
    const cuerpo = new FormData();
    cuerpo.append("archivo", archivo);
    cuerpo.append("conjunto", conjunto);
    cuerpo.append("modo", modo);
    if (confirmarRetiro) cuerpo.append("confirmar_retiro", "true");
    const token = localStorage.getItem("cauce.token");
    const r = await fetch(`${PREFIJO_API}/cargas`, { method: "POST", body: cuerpo, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!r.ok) {
      const error = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new Error(error?.error ?? `${r.status} al subir la carga`);
    }
    return { conjunto, carga: (await r.json()) as Carga, datos: null } as VersionCarga;
  }

  const esGeojson = /\.(geo)?json$/i.test(archivo.name);
  if (conjunto === "zonas" ? !esGeojson : !/\.csv$/i.test(archivo.name))
    throw new Error(conjunto === "zonas" ? "Las zonas van en un archivo GeoJSON (.geojson o .json)." : "Con los datos de ejemplo solo se leen archivos CSV. El servidor también aceptará XLSX.");
  const l = await limpiarArchivo(conjunto, archivo, modo, vigentes);
  const version = { ...l.version, carga: null as unknown as Carga } as VersionCarga;
  // Igual que el servidor: una carga completa que retiraría más del 20 % de lo vigente queda con errores.
  const legible = l.validos > 0 && l.columnasFaltantes.length === 0;
  const retiro = legible && modo === "completo" && !confirmarRetiro ? revisarRetiro(conjunto, vigentes[conjunto], version.datos!) : null;
  const hallazgos = l.columnasFaltantes.length
    ? [{ tipo: "fila_invalida" as const, cantidad: l.filasLeidas, ids: [], accion: `Faltan columnas obligatorias: ${l.columnasFaltantes.join(", ")}. No se usó ninguna fila.` }]
    : [...l.hallazgos, ...(retiro ? [retiro] : [])];
  const inmuebles = version.conjunto === "inmuebles" && version.datos ? version.datos : vigentes.inmuebles;
  const ids = new Set(inmuebles.map((i) => i.id_inmueble));
  version.carga = {
    id_carga: `carga-${String(numeroCarga).padStart(3, "0")}`,
    fecha: new Date().toISOString(),
    usuario,
    conjunto,
    estado: legible && !retiro ? "lista" : "con_errores",
    registros: registrosDe(version),
    inmuebles: inmuebles.length,
    hogares: (version.conjunto === "hogares" && version.datos ? version.datos : hogaresMock).filter((h) => ids.has(h.id_inmueble)).length,
    reporte: { archivo: archivo.name, filas_leidas: l.filasLeidas, filas_validas: l.validos, hallazgos },
  };
  return version;
}

/** Solo mock: puntajes oficiales con los datos vigentes (el servidor lo haría al procesar una carga). */
export function puntuarMock(datos: Pick<DatosApp, "zonas" | "eventos">): ResultadoInmueble[] {
  return calcularRiesgo({ inmuebles: inmueblesMock, hogares: hogaresMock, zonas: datos.zonas, eventos: datos.eventos }, PARAMETROS_POR_DEFECTO);
}
