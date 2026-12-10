// Envío de una notificación ya aprobada. Telegram, WhatsApp (Cloud API de Meta) y correo (Brevo) salen de verdad si están
// configurados, y solo para avisos a la zona: van a un grupo de Telegram, a números de WhatsApp de prueba y a un buzón de
// prueba, nunca a personas. SMS y llamada quedan simulados, y también todo aviso a un hogar: los datos son sintéticos y no
// hay teléfonos reales (Ley 1581 y reglas del reto).

import { Logger } from "@nestjs/common";
import type { Notificacion } from "@cauce/contrato";
import { enviarCorreo } from "../common/correo.js";
import type { Config } from "../config.js";
import type { DatosEnvio, ResultadoEnvio } from "./notificaciones.tipos.js";

/** Cuánto se espera a Telegram, Meta o Brevo antes de dar el envío por fallido. */
const ESPERA_MS = 8000;

export class Envios {
  private readonly log = new Logger("Envios");

  constructor(private readonly config: Pick<Config, "telegram" | "whatsapp" | "correo">) {}

  /** Canales que salen de verdad con la configuración actual. */
  canalesReales(): ("telegram" | "whatsapp" | "correo")[] {
    return [
      ...(this.config.telegram ? (["telegram"] as const) : []),
      ...(this.config.whatsapp ? (["whatsapp"] as const) : []),
      ...(this.config.correo?.destino ? (["correo"] as const) : []),
    ];
  }

  async enviar(n: Notificacion, datos: DatosEnvio): Promise<ResultadoEnvio> {
    if (n.tipo !== "alerta_zona") return "simulada";
    if (n.canal === "telegram" && this.config.telegram) return this.telegram(n, this.config.telegram);
    if (n.canal === "whatsapp" && this.config.whatsapp) return this.whatsapp(n, datos, this.config.whatsapp);
    if (n.canal === "correo" && this.config.correo?.destino) return this.correo(n, datos, this.config.correo, this.config.correo.destino);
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

  /**
   * Un mensaje por número de prueba, con el asunto en negrita arriba. Es texto libre: la Cloud API solo lo entrega si ese
   * número le escribió al de Cauce en las últimas 24 horas (para la demo, cada teléfono manda «hola» antes). "enviada" si
   * Meta aceptó el mensaje en al menos un número; los que no, quedan en el log por su posición, sin el número.
   */
  private async whatsapp(n: Notificacion, { asunto }: DatosEnvio, { token, idNumero, destinos, version }: NonNullable<Config["whatsapp"]>): Promise<ResultadoEnvio> {
    const texto = `*${asunto}*\n\n${n.mensaje}`;
    const resultados: ResultadoEnvio[] = [];
    for (const [i, to] of destinos.entries()) {
      resultados.push(
        await this.intentar(n, `WhatsApp (destino ${i + 1} de ${destinos.length})`, () =>
          fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(idNumero)}/messages`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: texto, preview_url: false } }),
            signal: AbortSignal.timeout(ESPERA_MS),
          }),
        ),
      );
    }
    return resultados.includes("enviada") ? "enviada" : "fallida";
  }

  private async correo(n: Notificacion, { asunto }: DatosEnvio, brevo: NonNullable<Config["correo"]>, destino: string): Promise<ResultadoEnvio> {
    return this.intentar(n, "Brevo", () => enviarCorreo(brevo, destino, asunto, n.mensaje));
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
