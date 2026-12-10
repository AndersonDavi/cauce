// Avisos: bandeja de notificaciones con aprobación humana. Política semiautomática: el sistema detecta y redacta solo,
// pero nada sale sin que alguien de planeación lo apruebe, y todo queda registrado (quién aprobó y cuándo).
//
// - real: llama a las rutas del contrato (GET/POST /notificaciones, /aprobar, /descartar y GET /alertas).
// - mock: la bandeja vive en memoria y en localStorage; los borradores de lluvia salen de reproducir la lluvia de ejemplo.

import { PREFIJO_API, type AlertaLluvia, type CanalNotificacion, type Notificacion } from "@cauce/contrato";
import { alertasDeLluvia, isoDeLectura } from "../avisos/alertas";
import { destinatariosHogares, type NotificacionVista } from "../avisos/grupos";
import { mensajePara, type ContextoAviso } from "../avisos/plantillas";
import { hogaresVigentesMock, MODO, type DatosApp } from "./cliente";

export interface ContextoAvisos {
  datos: DatosApp;
  /** Quien aprueba o descarta (queda en el registro). */
  usuario: string;
}

export interface BorradorAviso {
  tipo: "alerta_zona" | "hogar";
  id_zona: string;
  canales: CanalNotificacion[];
  mensaje: string;
}

// ---------- Real ----------

async function llamar<T>(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown): Promise<T> {
  const token = localStorage.getItem("cauce.token");
  const r = await fetch(`${PREFIJO_API}${ruta}`, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) {
    const error = (await r.json().catch(() => null)) as { error?: string } | null;
    throw new Error(error?.error ?? `${r.status} al pedir ${ruta}`);
  }
  return r.status === 204 ? (undefined as T) : ((await r.json().catch(() => undefined)) as T);
}

/**
 * ¿Hay avisos en la API? En modo real se pregunta una vez: si la API todavía no tiene las rutas de notificaciones (404),
 * la bandeja funciona en el navegador, igual que con los datos de ejemplo, y la vista lo dice.
 */
let enApi: Promise<boolean> | null = null;
function usarApi(): Promise<boolean> {
  if (MODO !== "real") return Promise.resolve(false);
  enApi ??= (async () => {
    const token = localStorage.getItem("cauce.token");
    const r = await fetch(`${PREFIJO_API}/notificaciones`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
    const hay = r?.status !== 404;
    if (!hay) enApi = Promise.resolve(false);
    return hay;
  })();
  return enApi;
}
/** true cuando la API no tiene avisos y la bandeja vive en este navegador. */
export async function avisosLocales(): Promise<boolean> {
  return MODO === "real" && !(await usarApi());
}

// ---------- Mock ----------

const CLAVE = "cauce.avisos";
/** Como en el servidor: cada alerta deja solo el borrador de WhatsApp. */
const CANALES_ALERTA_MOCK: CanalNotificacion[] = ["whatsapp"];

interface BandejaMock {
  /** Notificaciones vigentes (borradores y ya aprobadas). */
  notificaciones: Notificacion[];
  /** Notificaciones descartadas, para el historial. */
  descartadas: NotificacionVista[];
}

let bandeja: BandejaMock | null = null;

const guardar = () => {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(bandeja));
  } catch {
    // Sin espacio o sin localStorage: la bandeja sigue viva en memoria durante la sesión.
  }
};

const leerGuardada = (): BandejaMock | null => {
  try {
    const b = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as BandejaMock | null;
    return b && Array.isArray(b.notificaciones) && Array.isArray(b.descartadas) ? b : null;
  } catch {
    return null;
  }
};

/** Contexto de la plantilla de una zona (y de su alerta de lluvia, si la hay). */
export function contextoDeZona(datos: DatosApp, id_zona: string, destino: ContextoAviso["destino"], alerta?: AlertaLluvia | null): ContextoAviso | null {
  const f = datos.zonas.features.find((x) => x.properties.id_zona === id_zona);
  if (!f) return null;
  const estacion = alerta ? datos.estaciones.find((e) => e.id_estacion === alerta.id_estacion)?.nombre : null;
  return { amenaza: f.properties.tipo_amenaza, zona: f.properties.nombre_zona, destino, lluvia_mm_h: alerta?.lluvia_mm_h, umbral_mm_h: alerta?.umbral_mm_h, estacion };
}

const siguienteId = (b: BandejaMock) => {
  const mayor = Math.max(0, ...[...b.notificaciones, ...b.descartadas].map((n) => Number(n.id_notificacion.replace(/\D/g, "")) || 0));
  return (k: number) => `NOT-${String(mayor + k).padStart(5, "0")}`;
};

/** Borradores de las alertas de lluvia: una notificación por canal de cada zona que pasó su umbral. */
function sembrar(datos: DatosApp): BandejaMock {
  const b: BandejaMock = { notificaciones: [], descartadas: [] };
  let k = 0;
  const id = siguienteId(b);
  for (const a of alertasDeLluvia(datos.zonas, datos.estaciones, datos.lluvia)) {
    const ctx = contextoDeZona(datos, a.id_zona, "zona", a);
    if (!ctx) continue;
    const mensaje = mensajePara(ctx, CANALES_ALERTA_MOCK);
    for (const canal of CANALES_ALERTA_MOCK)
      b.notificaciones.push({
        id_notificacion: id(++k),
        tipo: "alerta_zona",
        canal,
        id_zona: a.id_zona,
        id_hogar: null,
        destino_enmascarado: "Toda la zona",
        mensaje,
        estado: "borrador",
        // El borrador nace cuando pasa la lluvia: así el demo es siempre el mismo.
        fecha: isoDeLectura(a.fecha_hora),
        origen: "alerta_lluvia",
        id_alerta: a.id_alerta,
        aprobada_por: null,
        fecha_aprobacion: null,
        fuente_texto: "plantilla",
      });
  }
  return b;
}

function bandejaMock(datos: DatosApp): BandejaMock {
  bandeja ??= leerGuardada();
  if (!bandeja) {
    bandeja = sembrar(datos);
    guardar();
  }
  return bandeja;
}

const espera = (ms = 220) => new Promise((r) => setTimeout(r, ms));

/** Solo mock: vuelve a los borradores de ejemplo (sirve para repetir el demo). */
export function reiniciarAvisosMock(): void {
  bandeja = null;
  localStorage.removeItem(CLAVE);
}

// ---------- Funciones que usa la vista ----------

export async function listarNotificaciones(ctx: ContextoAvisos): Promise<NotificacionVista[]> {
  if (await usarApi()) return [...(await llamar<Notificacion[]>("GET", "/notificaciones")), ...leerDescartadasReal()];
  await espera(120);
  const b = bandejaMock(ctx.datos);
  return [...b.notificaciones, ...b.descartadas];
}

export async function listarAlertas(ctx: ContextoAvisos): Promise<AlertaLluvia[]> {
  if (await usarApi()) return llamar<AlertaLluvia[]>("GET", "/alertas");
  return alertasDeLluvia(ctx.datos.zonas, ctx.datos.estaciones, ctx.datos.lluvia);
}

/**
 * Crea un borrador (POST /notificaciones). Una notificación por canal; en avisos a hogares, una por hogar que aceptó
 * avisos y por su canal preferido. En real el servidor elige los hogares: el navegador no los recibe.
 */
export async function crearBorrador(ctx: ContextoAvisos, borrador: BorradorAviso): Promise<Notificacion[]> {
  if (await usarApi()) {
    return Promise.all(
      borrador.canales.map((canal) =>
        llamar<Notificacion>("POST", "/notificaciones", {
          tipo: borrador.tipo,
          canal,
          id_zona: borrador.id_zona,
          id_hogar: null,
          mensaje: borrador.mensaje,
          origen: "manual",
          id_alerta: null,
          aprobada_por: null,
          fecha_aprobacion: null,
          fuente_texto: "plantilla",
        } satisfies Omit<Notificacion, "id_notificacion" | "estado" | "fecha" | "destino_enmascarado">),
      ),
    );
  }
  await espera();
  const b = bandejaMock(ctx.datos);
  const id = siguienteId(b);
  const fecha = new Date().toISOString();
  const base = { id_zona: borrador.id_zona, mensaje: borrador.mensaje, estado: "borrador" as const, fecha, origen: "manual" as const, id_alerta: null, aprobada_por: null, fecha_aprobacion: null, fuente_texto: "plantilla" as const };
  const nuevas: Notificacion[] = [];
  if (borrador.tipo === "alerta_zona") {
    for (const canal of borrador.canales) nuevas.push({ ...base, id_notificacion: id(nuevas.length + 1), tipo: "alerta_zona", canal, id_hogar: null, destino_enmascarado: "Toda la zona" });
  } else {
    // Solo hogares que aceptaron avisos, por el canal que prefieren.
    for (const d of destinatariosHogares(borrador.id_zona, hogaresVigentesMock(), ctx.datos.inmuebles, borrador.canales))
      nuevas.push({ ...base, id_notificacion: id(nuevas.length + 1), tipo: "hogar", canal: d.canal, id_hogar: d.hogar.id_hogar, destino_enmascarado: d.hogar.telefono_enmascarado });
    if (!nuevas.length) throw new Error("Ningún hogar de la zona aceptó recibir avisos por esos canales.");
  }
  b.notificaciones.push(...nuevas);
  guardar();
  return nuevas;
}

/**
 * Aprueba un aviso (todas sus notificaciones). Puede llevar el texto corregido. En real el servidor decide el resultado
 * (por WhatsApp: enviada si es a toda la zona, simulada si es a hogares); en mock todo queda como simulada.
 */
export async function aprobarAviso(ctx: ContextoAvisos, ids: string[], mensaje: string): Promise<Notificacion[]> {
  if (await usarApi()) return Promise.all(ids.map((id) => llamar<Notificacion>("POST", `/notificaciones/${encodeURIComponent(id)}/aprobar`, { id, mensaje })));
  await espera(380);
  const b = bandejaMock(ctx.datos);
  const ahora = new Date().toISOString();
  const aprobadas: Notificacion[] = [];
  b.notificaciones = b.notificaciones.map((n) => {
    if (!ids.includes(n.id_notificacion) || n.estado !== "borrador") return n;
    const a: Notificacion = { ...n, mensaje, estado: "simulada", aprobada_por: ctx.usuario, fecha_aprobacion: ahora };
    aprobadas.push(a);
    return a;
  });
  if (!aprobadas.length) throw new Error("El aviso ya no está por aprobar.");
  guardar();
  return aprobadas;
}

// En real el servidor borra el borrador; el rastro del descarte queda en este navegador.
const CLAVE_DESCARTADAS = "cauce.avisos.descartadas";
const leerDescartadasReal = (): NotificacionVista[] => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_DESCARTADAS) ?? "[]") as NotificacionVista[];
  } catch {
    return [];
  }
};

/** Descarta un borrador (POST /notificaciones/:id/descartar): se quita de "Por aprobar" y queda anotado en el historial. */
export async function descartarAviso(ctx: ContextoAvisos, filas: NotificacionVista[]): Promise<void> {
  const ahora = new Date().toISOString();
  const marcadas: NotificacionVista[] = filas.map((n) => ({ ...n, estado: "descartada", descartada_por: ctx.usuario, fecha_descarte: ahora }));
  if (await usarApi()) {
    await Promise.all(filas.map((n) => llamar<void>("POST", `/notificaciones/${encodeURIComponent(n.id_notificacion)}/descartar`, { id: n.id_notificacion })));
    localStorage.setItem(CLAVE_DESCARTADAS, JSON.stringify([...leerDescartadasReal(), ...marcadas].slice(-200)));
    return;
  }
  await espera();
  const b = bandejaMock(ctx.datos);
  const ids = new Set(filas.map((n) => n.id_notificacion));
  b.notificaciones = b.notificaciones.filter((n) => !ids.has(n.id_notificacion));
  b.descartadas.push(...marcadas);
  guardar();
}

/** ¿Hay simulacros y aclaraciones? Solo con la API: el envío sin revisión vive en el servidor. */
export async function conEnvioSinRevision(): Promise<boolean> {
  return usarApi();
}

/** Simulacro de lluvia en una zona (POST /alertas/simular): deja la alerta y sus borradores, que salen solos si nadie los revisa. */
export async function simularAlerta(id_zona: string): Promise<AlertaLluvia> {
  if (!(await usarApi())) throw new Error("El simulacro necesita la API.");
  return llamar<AlertaLluvia>("POST", "/alertas/simular", { id_zona });
}

/** Aclara un aviso ya enviado (POST /notificaciones/:id/aclarar), una vez por canal. */
export async function aclararAviso(ids: string[]): Promise<Notificacion[]> {
  if (!(await usarApi())) throw new Error("La aclaración necesita la API.");
  return Promise.all(ids.map((id) => llamar<Notificacion>("POST", `/notificaciones/${encodeURIComponent(id)}/aclarar`, {})));
}
