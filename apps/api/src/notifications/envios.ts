// Envío de una notificación ya aprobada. Telegram y correo (Brevo) salen de verdad si están configurados, y solo para
// avisos a la zona: van a un grupo de Telegram y a un buzón de prueba, nunca a personas. SMS, WhatsApp y llamada quedan
// simulados, y también todo aviso a un hogar: los datos son sintéticos y no hay teléfonos reales (Ley 1581 y reglas del reto).

import { Logger } from "@nestjs/common";
import type { Notificacion } from "@cauce/contrato";
import type { Config } from "../config.js";
import type { DatosEnvio, ResultadoEnvio } from "./notificaciones.tipos.js";

/** Cuánto se espera a Telegram o Brevo antes de dar el envío por fallido. */
const ESPERA_MS = 8000;

export class Envios {
  private readonly log = new Logger("Envios");

  constructor(private readonly config: Pick<Config, "telegram" | "correo">) {}

  /** Canales que salen de verdad con la configuración actual. */
  canalesReales(): ("telegram" | "correo")[] {
    return [...(this.config.telegram ? (["telegram"] as const) : []), ...(this.config.correo ? (["correo"] as const) : [])];
  }

  async enviar(n: Notificacion, datos: DatosEnvio): Promise<ResultadoEnvio> {
    if (n.tipo !== "alerta_zona") return "simulada";
    if (n.canal === "telegram" && this.config.telegram) return this.telegram(n, this.config.telegram);
    if (n.canal === "correo" && this.config.correo) return this.correo(n, datos, this.config.correo);
    return "simulada";
  }

  private async telegram(n: Notificacion, { token, chat }: NonNullable<Config["telegram"]>): Promise<ResultadoEnvio> {
    // La URL lleva el token: nunca se escribe en logs.
    return this.intentar(n, "Telegram", () =>
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: n.mensaje }),
        signal: AbortSignal.timeout(ESPERA_MS),
      }),
    );
  }

  private async correo(n: Notificacion, { asunto }: DatosEnvio, { claveBrevo, remitente, destino }: NonNullable<Config["correo"]>): Promise<ResultadoEnvio> {
    return this.intentar(n, "Brevo", () =>
      fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", accept: "application/json", "api-key": claveBrevo },
        body: JSON.stringify({ sender: { email: remitente, name: "Cauce" }, to: [{ email: destino }], subject: asunto, textContent: n.mensaje }),
        signal: AbortSignal.timeout(ESPERA_MS),
      }),
    );
  }

  /** "enviada" si el servicio respondió bien; "fallida" si no, sin dejar en el log nada más que el código HTTP. */
  private async intentar(n: Notificacion, servicio: string, llamada: () => Promise<Response>): Promise<ResultadoEnvio> {
    try {
      const r = await llamada();
      if (r.ok) return "enviada";
      this.log.warn(`${n.id_notificacion}: ${servicio} respondió ${r.status}`);
    } catch (error) {
      this.log.warn(`${n.id_notificacion}: no se pudo llegar a ${servicio} (${error instanceof Error ? error.name : "error"})`);
    }
    return "fallida";
  }
}
