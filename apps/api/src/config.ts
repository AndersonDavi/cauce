// Configuración de la API: solo variables de entorno (ver .env.example). Nada de secretos en el código.

import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Config } from "./config.tipos.js";

export type { Config, ConfigCorreo, ConfigQvac, ConfigTelegram } from "./config.tipos.js";

export const CONFIG = Symbol("CONFIG");

export function leerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const almacen = env.ALMACEN === "postgres" ? "postgres" : "memoria";
  if (almacen === "postgres" && !env.DATABASE_URL) throw new Error("ALMACEN=postgres necesita DATABASE_URL");
  return {
    puerto: Number(env.PUERTO ?? 8787),
    host: env.HOST ?? "127.0.0.1",
    almacen,
    urlBaseDatos: env.DATABASE_URL ?? null,
    carpetaSample: env.CARPETA_SAMPLE || fileURLToPath(new URL("../../../data/sample", import.meta.url)),
    qvac: env.QVAC_URL
      ? { url: env.QVAC_URL.replace(/\/+$/, ""), clave: env.QVAC_API_KEY || null, modelo: env.QVAC_MODELO || null }
      : null,
    secretoSesion: env.SECRETO_SESION || randomBytes(32).toString("hex"),
    secretoGenerado: !env.SECRETO_SESION,
    claveDemo: env.CLAVE_DEMO || "cauce-demo",
    // Cada canal real necesita todas sus variables; si falta alguna, queda simulado.
    telegram: env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chat: env.TELEGRAM_CHAT_ID } : null,
    correo: env.BREVO_API_KEY && env.CORREO_REMITENTE ? { claveBrevo: env.BREVO_API_KEY, remitente: env.CORREO_REMITENTE, destino: env.CORREO_DESTINO || null } : null,
    urlPublica: env.URL_PUBLICA ? env.URL_PUBLICA.trim().replace(/\/+$/, "") : null,
    limiteIngresos: Number(env.LIMITE_INGRESOS_POR_MINUTO) || 10,
    limiteRecuperacion: Number(env.LIMITE_RECUPERACION) || 5,
    produccion: env.NODE_ENV === "production",
  };
}
