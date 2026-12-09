// Forma de la configuración de la API. Los valores se leen en config.ts.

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
  /** Secreto con el que se firman las sesiones. Nunca se escribe en logs ni en respuestas. */
  secretoSesion: string;
  /** true si no vino SECRETO_SESION y se generó uno al arrancar: las sesiones no sobreviven a un reinicio. */
  secretoGenerado: boolean;
  /** Clave de los usuarios de prueba (ver README). Es de demostración: nunca una clave real. */
  claveDemo: string;
}

export interface ConfigQvac {
  /** Base del servidor (`qvac serve --openai`), sin `/v1`. */
  url: string;
  /** Token Bearer del servidor. Nunca se escribe en logs ni en respuestas. */
  clave: string | null;
  modelo: string | null;
}
