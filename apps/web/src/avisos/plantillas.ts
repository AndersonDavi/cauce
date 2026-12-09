// Plantillas de los avisos y largo del SMS. Módulo puro: sin React ni red, para probarlo con vitest.
// El texto lo escribe una plantilla (o la IA local, más adelante); las cifras vienen de la alerta, nunca se inventan.

import type { CanalContacto, CanalNotificacion, TipoAmenaza } from "@cauce/contrato";

/** Un SMS de un solo mensaje cabe en 160 caracteres. Pasado ese largo se parte en mensajes de 153. */
export const LIMITE_SMS = 160;
export const LIMITE_SMS_PARTIDO = 153;

export const TODOS_LOS_CANALES: CanalNotificacion[] = ["sms", "whatsapp", "llamada", "telegram", "correo"];
/** A un hogar solo se le escribe por donde pidió que lo contactaran (y aceptó): su canal preferido. */
export const CANALES_HOGAR: CanalNotificacion[] = ["sms", "whatsapp", "llamada"];

export const ETIQUETA_CANAL: Record<CanalNotificacion, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  llamada: "Llamada",
  telegram: "Telegram",
  correo: "Correo",
};

/** Canal del hogar → canal del aviso. "Visita presencial" no se avisa desde aquí: la hace un funcionario. */
export function canalDeHogar(c: CanalContacto): CanalNotificacion | null {
  switch (c) {
    case "SMS":
      return "sms";
    case "WhatsApp":
      return "whatsapp";
    case "Llamada":
      return "llamada";
    default:
      return null;
  }
}

export type DestinoAviso = "zona" | "hogar";

export interface ContextoAviso {
  amenaza: TipoAmenaza;
  /** Nombre de la zona tal como viene de los datos ("Inundación San Isidro - La Esperanza"). */
  zona: string;
  /** Si el aviso nace de una alerta de lluvia. */
  lluvia_mm_h?: number | null;
  umbral_mm_h?: number | null;
  estacion?: string | null;
  destino?: DestinoAviso;
}

const AMENAZA: Record<TipoAmenaza, { evento: string; riesgo: string; riesgoCorto: string; accion: string; accionCorta: string }> = {
  inundacion: {
    evento: "inundación",
    riesgo: "riesgo de inundación",
    riesgoCorto: "riesgo de inundación",
    accion: "Aléjese del cauce, suba a un lugar alto y no cruce corrientes de agua.",
    accionCorta: "Aléjese del cauce y suba a un lugar alto.",
  },
  deslizamiento: {
    evento: "deslizamiento",
    riesgo: "riesgo de deslizamiento",
    riesgoCorto: "riesgo de deslizamiento",
    accion: "Aléjese de la ladera y de los muros, y esté atento a grietas o ruidos del terreno.",
    accionCorta: "Aléjese de la ladera y esté atento a grietas.",
  },
  incendio_forestal: {
    evento: "incendio de cobertura vegetal",
    riesgo: "riesgo de incendio de cobertura vegetal",
    riesgoCorto: "riesgo de incendio",
    accion: "No haga quemas, prepare documentos y medicinas, y esté listo para salir si se lo indican.",
    accionCorta: "No haga quemas y esté listo para salir si se lo indican.",
  },
};

/** "Inundación San Isidro - La Esperanza" → "San Isidro - La Esperanza"; "Ladera Loma Verde" → "la ladera Loma Verde". */
export function lugarDe(nombreZona: string): string {
  const n = nombreZona.trim();
  if (/^ladera\s+/i.test(n)) return `la ladera ${n.replace(/^ladera\s+/i, "")}`;
  return n.replace(/^inundaci[oó]n\s+(ribere[ñn]a\s+)?/i, "").replace(/^cobertura vegetal\s+/i, "") || n;
}

const mmH = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/** Qué tan largo puede ser el texto: con SMS entre los canales hay que caber en 160. */
export type Forma = "corta" | "larga";

export function formaPara(canales: CanalNotificacion[]): Forma {
  return canales.includes("sms") ? "corta" : "larga";
}

/**
 * Texto base del aviso. `corta` (para SMS) nunca pasa de 160 caracteres: si el nombre de la zona es muy largo se recorta.
 * `larga` (WhatsApp, correo, Telegram, llamada) agrega la lectura de lluvia y la estación cuando el aviso nace de una alerta.
 */
export function plantillaMensaje(ctx: ContextoAviso, forma: Forma): string {
  const a = AMENAZA[ctx.amenaza];
  const hogar = ctx.destino === "hogar";
  // El fuego no depende de la lluvia: aunque llegue una lectura, no se cita.
  const conLluvia = ctx.lluvia_mm_h != null && ctx.amenaza !== "incendio_forestal";
  const armar = (lugar: string): string => {
    if (forma === "corta") {
      const que = conLluvia ? `lluvia intensa y ${a.riesgoCorto}` : a.riesgoCorto;
      return hogar
        ? `Aviso para su hogar en ${lugar}: ${que}. ${a.accionCorta} Emergencias: 123.`
        : `Alerta en ${lugar}: ${que}. ${a.accionCorta} Emergencias: 123.`;
    }
    const partes = [hogar ? `Aviso para su hogar en ${lugar}: ${a.riesgo}.` : `Alerta de ${a.evento} en ${lugar}.`];
    if (conLluvia) {
      const donde = ctx.estacion ? `La ${ctx.estacion.replace(/^estaci[oó]n\s+/i, "estación ")}` : "La estación";
      partes.push(
        ctx.umbral_mm_h != null
          ? `${donde} midió ${mmH(ctx.lluvia_mm_h!)} mm/h de lluvia, por encima del umbral de ${mmH(ctx.umbral_mm_h)} mm/h.`
          : `${donde} midió ${mmH(ctx.lluvia_mm_h!)} mm/h de lluvia.`,
      );
    }
    partes.push(a.accion, "Si hay peligro inmediato, llame al 123.");
    if (hogar) partes.push("Recibe este aviso porque aceptó recibir notificaciones.");
    return partes.join(" ");
  };
  let lugar = lugarDe(ctx.zona);
  let texto = armar(lugar);
  if (forma === "corta") {
    // Recortar el nombre hasta que quepa; con un nombre normal nunca llega aquí.
    while (texto.length > LIMITE_SMS && lugar.length > 8) {
      lugar = `${lugar.slice(0, Math.max(7, lugar.length - 4)).trimEnd()}…`;
      texto = armar(lugar);
    }
  }
  return texto;
}

/** Texto base para el conjunto de canales elegidos. */
export const mensajePara = (ctx: ContextoAviso, canales: CanalNotificacion[]) => plantillaMensaje(ctx, formaPara(canales));

// ---------- Cada canal lo muestra a su manera ----------

export const asuntoCorreo = (ctx: ContextoAviso) => `Alerta de ${AMENAZA[ctx.amenaza].evento} en ${lugarDe(ctx.zona)}`;

/** WhatsApp lleva un título en negrita (con asteriscos, como se escribe allá) y el cuerpo debajo. */
export const tituloWhatsapp = (ctx: ContextoAviso) => `Alerta de ${AMENAZA[ctx.amenaza].evento}`;

/** Guion para quien llama: saludo, aviso, repetición del aviso y cierre. */
export function guionLlamada(texto: string): string[] {
  return ["Buenos días. Le habla la oficina de gestión del riesgo con un aviso importante.", texto.trim(), "Repito el aviso para que quede claro.", "Gracias por su atención."];
}

// ---------- Largo del SMS ----------

export interface LargoSms {
  caracteres: number;
  limite: number;
  /** Cuántos mensajes de SMS saldrían (1 si cabe en 160). */
  mensajes: number;
  excede: boolean;
  /** Caracteres que faltan para el límite (negativo si se pasó). */
  restantes: number;
}

export function largoSms(texto: string): LargoSms {
  // Se cuentan caracteres Unicode (un emoji o una tilde cuentan uno), no unidades UTF-16.
  const caracteres = [...texto].length;
  const mensajes = caracteres <= LIMITE_SMS ? (caracteres === 0 ? 0 : 1) : Math.ceil(caracteres / LIMITE_SMS_PARTIDO);
  return { caracteres, limite: LIMITE_SMS, mensajes, excede: caracteres > LIMITE_SMS, restantes: LIMITE_SMS - caracteres };
}
