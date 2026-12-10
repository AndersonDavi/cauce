// Los avisos viajan por el contrato de a una notificación por canal (y por hogar). La bandeja los junta: un borrador de
// una zona por SMS y WhatsApp son dos notificaciones, pero para quien aprueba es un solo aviso. Módulo puro.

import type { CanalNotificacion, EstadoNotificacion, Hogar, InmuebleMapa, Notificacion } from "@cauce/contrato";
import { canalDeHogar } from "./plantillas";

export type EstadoAviso = EstadoNotificacion | "descartada";

/** Una notificación para la bandeja: igual que la del contrato, más el rastro de un descarte (solo vive en el navegador). */
export interface NotificacionVista extends Omit<Notificacion, "estado"> {
  estado: EstadoAviso;
  descartada_por?: string | null;
  fecha_descarte?: string | null;
}

export interface GrupoAviso {
  clave: string;
  tipo: Notificacion["tipo"];
  id_zona: string | null;
  estado: EstadoAviso;
  mensaje: string;
  fecha: string;
  origen: NonNullable<Notificacion["origen"]>;
  sale_solo: string | null;
  sin_revision: boolean;
  aclara: string | null;
  aclarado_por: string | null;
  id_alerta: string | null;
  fuente_texto: "qvac" | "plantilla";
  aprobada_por: string | null;
  fecha_aprobacion: string | null;
  descartada_por: string | null;
  fecha_descarte: string | null;
  ids: string[];
  /** Canales distintos, en el orden en que aparecen. */
  canales: CanalNotificacion[];
  /** Notificaciones por canal (en avisos a hogares, hogares por canal). */
  porCanal: Partial<Record<CanalNotificacion, number>>;
  /** Hogares que recibirán el aviso; null si es a toda la zona o si el servidor los elige y no los informa. */
  hogares: number | null;
  /** Destinos enmascarados de muestra (nunca un teléfono completo). */
  muestra: string[];
}

const MUESTRA = 3;

/** Juntos van los avisos que son el mismo para quien aprueba: misma zona, texto, origen y estado, creados en el mismo minuto. */
function claveDe(n: NotificacionVista): string {
  return [
    n.tipo,
    n.id_zona ?? "",
    n.origen ?? "manual",
    n.id_alerta ?? "",
    n.estado,
    n.mensaje,
    n.fecha.slice(0, 16),
    n.fecha_aprobacion?.slice(0, 16) ?? "",
    n.fecha_descarte?.slice(0, 16) ?? "",
  ].join("|");
}

export function agruparAvisos(notificaciones: NotificacionVista[]): GrupoAviso[] {
  const grupos = new Map<string, GrupoAviso>();
  for (const n of notificaciones) {
    const clave = claveDe(n);
    let g = grupos.get(clave);
    if (!g) {
      g = {
        clave,
        tipo: n.tipo,
        id_zona: n.id_zona,
        estado: n.estado,
        mensaje: n.mensaje,
        fecha: n.fecha,
        origen: n.origen ?? "manual",
        sale_solo: n.sale_solo ?? null,
        sin_revision: n.sin_revision ?? false,
        aclara: n.aclara ?? null,
        aclarado_por: n.aclarado_por ?? null,
        id_alerta: n.id_alerta ?? null,
        fuente_texto: n.fuente_texto ?? "plantilla",
        aprobada_por: n.aprobada_por ?? null,
        fecha_aprobacion: n.fecha_aprobacion ?? null,
        descartada_por: n.descartada_por ?? null,
        fecha_descarte: n.fecha_descarte ?? null,
        ids: [],
        canales: [],
        porCanal: {},
        hogares: null,
        muestra: [],
      };
      grupos.set(clave, g);
    }
    g.ids.push(n.id_notificacion);
    if (!g.canales.includes(n.canal)) g.canales.push(n.canal);
    g.porCanal[n.canal] = (g.porCanal[n.canal] ?? 0) + 1;
    if (n.tipo === "hogar" && n.id_hogar) g.hogares = (g.hogares ?? 0) + 1;
    if (g.muestra.length < MUESTRA && n.id_hogar && n.destino_enmascarado && !g.muestra.includes(n.destino_enmascarado)) g.muestra.push(n.destino_enmascarado);
  }
  return [...grupos.values()];
}

/** Hogares de una zona que aceptaron avisos y a quién le toca cada canal. Quien pidió "visita presencial" no entra. */
export function destinatariosHogares(id_zona: string, hogares: Hogar[], inmuebles: InmuebleMapa[], canales: CanalNotificacion[]): { hogar: Hogar; canal: CanalNotificacion }[] {
  const enZona = new Set(inmuebles.filter((i) => i.id_zona === id_zona).map((i) => i.id_inmueble));
  const salida: { hogar: Hogar; canal: CanalNotificacion }[] = [];
  for (const h of hogares) {
    if (!h.acepta_notificaciones || !enZona.has(h.id_inmueble)) continue;
    const canal = canalDeHogar(h.canal_contacto_preferido);
    if (canal && canales.includes(canal)) salida.push({ hogar: h, canal });
  }
  return salida;
}

/** Cuántos hogares le tocan a cada canal. */
export function desglosePorCanal(destinatarios: { canal: CanalNotificacion }[]): Partial<Record<CanalNotificacion, number>> {
  const r: Partial<Record<CanalNotificacion, number>> = {};
  for (const d of destinatarios) r[d.canal] = (r[d.canal] ?? 0) + 1;
  return r;
}
