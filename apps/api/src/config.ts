// Configuración de la API: solo variables de entorno (ver .env.example). Nada de secretos en el código.

import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Config, ConfigSuperadmin, ConfigWhatsapp } from "./config.tipos.js";

export type { Config, ConfigCorreo, ConfigQvac, ConfigSuperadmin, ConfigTelegram, ConfigWhatsapp } from "./config.tipos.js";

export const CONFIG = Symbol("CONFIG");

/** La clave del superadministrador sigue la misma regla que cualquier otra: 8 caracteres o más, con letras y números. */
const CLAVE_ACEPTABLE = /^(?=.*\p{L})(?=.*\d).{8,200}$/u;

/**
 * El superadministrador sale de SUPERADMIN_CORREO y SUPERADMIN_CLAVE. Sin ellas, en desarrollo hay uno de prueba con la
 * clave de demostración; en producción no hay ninguno: una cuenta que crea cuentas no puede tener una clave conocida.
 */
function leerSuperadmin(env: NodeJS.ProcessEnv, produccion: boolean, claveDemo: string): ConfigSuperadmin | null {
  const correo = env.SUPERADMIN_CORREO?.trim().toLowerCase();
  const clave = env.SUPERADMIN_CLAVE;
  if (correo && clave) {
    if (produccion && !CLAVE_ACEPTABLE.test(clave)) throw new Error("SUPERADMIN_CLAVE debe tener al menos 8 caracteres, con letras y números");
    return { correo, clave };
  }
  if (correo || clave) throw new Error("SUPERADMIN_CORREO y SUPERADMIN_CLAVE van juntas: falta una de las dos");
  return produccion ? null : { correo: "superadmin@cauce.example", clave: claveDemo };
}

/**
 * WhatsApp necesita WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID y WHATSAPP_DESTINOS (números de prueba separados por coma,
 * con indicativo: +57 300 123 4567). Sin alguna de las tres, el canal queda simulado; un número que no se entiende detiene
 * el arranque para no creer que el aviso llega a donde no llega.
 */
function leerWhatsapp(env: NodeJS.ProcessEnv): ConfigWhatsapp | null {
  const token = env.WHATSAPP_TOKEN?.trim();
  const idNumero = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const crudos = (env.WHATSAPP_DESTINOS ?? "").split(",").map((d) => d.trim()).filter(Boolean);
  if (!token || !idNumero || !crudos.length) return null;
  const destinos = crudos.map((d) => {
    const digitos = d.replace(/[\s()+-]/g, "");
    if (!/^\d{8,15}$/.test(digitos)) throw new Error("WHATSAPP_DESTINOS: cada número va con indicativo y solo dígitos, espacios, + o guiones");
    return digitos;
  });
  return { token, idNumero, destinos: [...new Set(destinos)], version: env.WHATSAPP_API_VERSION?.trim() || "v23.0" };
}

/** «no» apaga el envío sin revisión; un número son minutos (0 = enseguida, admite decimales); vacío, 10. */
function minutosSinRevision(valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === "") return 10 * 60_000;
  if (/^(no|false)$/i.test(valor.trim())) return null;
  const min = Number(valor);
  return Number.isFinite(min) && min >= 0 ? Math.round(min * 60_000) : 10 * 60_000;
}

export function leerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const produccion = env.NODE_ENV === "production";
  const claveDemo = env.CLAVE_DEMO || "cauce-demo";
  const almacen = env.ALMACEN === "postgres" ? "postgres" : "memoria";
  if (almacen === "postgres" && !env.DATABASE_URL) throw new Error("ALMACEN=postgres necesita DATABASE_URL");
  return {
    puerto: Number(env.PUERTO ?? 8787),
    host: env.HOST ?? "127.0.0.1",
    almacen,
    urlBaseDatos: env.DATABASE_URL ?? null,
    carpetaSample: env.CARPETA_SAMPLE || fileURLToPath(new URL("../../../data/sample", import.meta.url)),
    qvac: env.QVAC_URL
      ? { url: env.QVAC_URL.replace(/\/+$/, ""), clave: env.QVAC_API_KEY || null, modelo: env.QVAC_MODELO || null, limiteMs: (Number(env.QVAC_LIMITE_S) || 15) * 1000, sinRazonar: /^(1|si|sí|true)$/i.test(env.QVAC_SIN_RAZONAR ?? "") }
      : null,
    secretoSesion: env.SECRETO_SESION || randomBytes(32).toString("hex"),
    secretoGenerado: !env.SECRETO_SESION,
    claveDemo,
    superadmin: leerSuperadmin(env, produccion, claveDemo),
    urlWeb: (env.URL_WEB || "http://localhost:5173").replace(/\/+$/, ""),
    // Cada canal real necesita todas sus variables; si falta alguna, queda simulado.
    telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chat: env.TELEGRAM_CHAT_ID } : null,
    whatsapp: leerWhatsapp(env),
    correo: env.BREVO_API_KEY && env.CORREO_REMITENTE ? { claveBrevo: env.BREVO_API_KEY, remitente: env.CORREO_REMITENTE, destino: env.CORREO_DESTINO || null } : null,
    envioSinRevisionMs: minutosSinRevision(env.ENVIO_SIN_REVISION_MIN),
    limiteIngresos: Number(env.LIMITE_INGRESOS_POR_MINUTO) || 10,
    limiteRecuperacion: Number(env.LIMITE_RECUPERACION) || 5,
    // La consulta pública es lo que más visitas recibe: su respuesta se guarda unos segundos (30 por defecto).
    cachePublicoMs: (env.CACHE_PUBLICO_S === undefined || env.CACHE_PUBLICO_S.trim() === "" ? 30 : Math.max(0, Number(env.CACHE_PUBLICO_S) || 0)) * 1000,
    produccion,
  };
}
