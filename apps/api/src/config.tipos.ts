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
  /** Cuenta del superadministrador, el único que crea gestores. null = no hay y nadie puede crear cuentas. */
  superadmin: ConfigSuperadmin | null;
  /**
   * Dirección con la que la gente abre la web, sin barra final. Con ella se arman los enlaces que van por correo y la
   * dirección del logo de los correos (este solo si la dirección es pública: Gmail no puede pedirlo a localhost).
   */
  urlWeb: string;
  /** Bot de Telegram para los avisos a la zona. null = el canal queda simulado. */
  telegram: ConfigTelegram | null;
  /** WhatsApp por la Cloud API de Meta para los avisos a la zona, a números de prueba. null = el canal queda simulado. */
  whatsapp: ConfigWhatsapp | null;
  /** Correo por Brevo: avisos a la zona (si hay buzón de destino), códigos para recuperar la clave e invitaciones. null = sin correo. */
  correo: ConfigCorreo | null;
  /**
   * Minutos que un borrador de una alerta de lluvia reciente espera a una persona antes de salir solo a la zona
   * (ENVIO_SIN_REVISION_MIN, 10 por defecto; «no» lo apaga y todo espera aprobación).
   */
  envioSinRevisionMs: number | null;
  /** Ingresos por minuto desde una misma dirección antes de responder 429. */
  limiteIngresos: number;
  /** Cuánto se guarda la respuesta de la consulta pública (ms); 0 la calcula en cada visita. */
  cachePublicoMs: number;
  /** Pedidos de código para recuperar la clave cada 10 minutos desde una misma dirección. */
  limiteRecuperacion: number;
  /** NODE_ENV=production. En desarrollo, sin Brevo, el código de recuperación y el enlace de invitación salen en el log para poder probar. */
  produccion: boolean;
}

export interface ConfigSuperadmin {
  correo: string;
  /** Clave inicial. Nunca se escribe en logs ni en respuestas. */
  clave: string;
}

export interface ConfigTelegram {
  /** Token del bot. Nunca se escribe en logs ni en respuestas. */
  token: string;
  /** Chat o grupo de prueba que recibe los avisos. */
  chat: string;
}

export interface ConfigWhatsapp {
  /** Token de acceso de la Cloud API. Nunca se escribe en logs ni en respuestas. */
  token: string;
  /** Id del número que envía (Phone number ID en el panel de Meta), no el número en sí. */
  idNumero: string;
  /** Números de prueba que reciben los avisos a la zona, solo dígitos con indicativo (573001234567). */
  destinos: string[];
  /** Versión de la Graph API, por ejemplo v23.0. */
  version: string;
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
  /**
   * Cuánto se espera cada respuesta (QVAC_LIMITE_S, 15 s por defecto). Un QVAC en un portátil, sin GPU dedicada, tarda
   * más con el contexto del chat: súbelo para que no caiga a la plantilla.
   */
  limiteMs: number;
  /**
   * QVAC_SIN_RAZONAR=1: agrega `/no_think` al mensaje de sistema. Los Qwen3 pequeños en local ignoran `reasoning_effort`
   * y se ponen a razonar antes de responder; con esto contestan directo (en un portátil, la diferencia son minutos).
   */
  sinRazonar: boolean;
}
