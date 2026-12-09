// Configuración de la API: solo variables de entorno (ver .env.example). Nada de secretos en el código.

import { fileURLToPath } from "node:url";

export interface Config {
  puerto: number;
  /** 127.0.0.1 en desarrollo. Dentro del contenedor se usa 0.0.0.0: la red de Docker no sale del equipo. */
  host: string;
  almacen: "memoria" | "postgres";
  urlBaseDatos: string | null;
  /** Carpeta con el sample del reto, para la carga inicial. */
  carpetaSample: string;
  /** Servidor de QVAC para redactar. null = no hay servidor configurado y se usan plantillas. */
  qvac: ConfigQvac | null;
}

export interface ConfigQvac {
  /** Base del servidor (`qvac serve --openai`), sin `/v1`. */
  url: string;
  /** Token Bearer del servidor. Nunca se escribe en logs ni en respuestas. */
  clave: string | null;
  modelo: string | null;
}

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
  };
}
