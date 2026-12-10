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
  /** Bot de Telegram para los avisos a la zona. null = el canal queda simulado. */
  telegram: ConfigTelegram | null;
  /** Correo por Brevo: avisos a la zona (si hay buzón de destino) y códigos para recuperar la clave. null = sin correo. */
  correo: ConfigCorreo | null;
  /** Dirección pública de la app (https://…, sin / al final). Los correos piden de ahí el logo. null = sin logo en imagen. */
  urlPublica: string | null;
  /** Ingresos por minuto desde una misma dirección antes de responder 429. */
  limiteIngresos: number;
  /** Pedidos de código para recuperar la clave cada 10 minutos desde una misma dirección. */
  limiteRecuperacion: number;
  /** NODE_ENV=production. En desarrollo, sin Brevo, el código de recuperación sale en el log para poder probar. */
  produccion: boolean;
}

export interface ConfigTelegram {
  /** Token del bot. Nunca se escribe en logs ni en respuestas. */
  token: string;
  /** Chat o grupo de prueba que recibe los avisos. */
  chat: string;
}

export interface ConfigCorreo {
  /** Clave de la API de Brevo. Nunca se escribe en logs ni en respuestas. */
  claveBrevo: string;
  /** Remitente verificado en Brevo. */
  remitente: string;
  /** Buzón de prueba que recibe los avisos a la zona. null = esos avisos quedan simulados. */
  destino: string | null;
}

export interface ConfigQvac {
  /** Base del servidor (`qvac serve --openai`), sin `/v1`. */
  url: string;
  /** Token Bearer del servidor. Nunca se escribe en logs ni en respuestas. */
  clave: string | null;
  modelo: string | null;
}
