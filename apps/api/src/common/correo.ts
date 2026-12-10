// Envío de un correo por Brevo. Lo usan los avisos a la zona y la recuperación de la clave.

import type { ConfigCorreo } from "../config.js";

/** Cuánto se espera a Brevo antes de dar el envío por fallido. */
const ESPERA_MS = 8000;

/** Llama a Brevo y devuelve su respuesta. La clave va en una cabecera: nunca en la URL ni en logs. */
export function enviarCorreo(brevo: Pick<ConfigCorreo, "claveBrevo" | "remitente">, para: string, asunto: string, texto: string): Promise<Response> {
  return fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json", "api-key": brevo.claveBrevo },
    body: JSON.stringify({ sender: { email: brevo.remitente, name: "Cauce" }, to: [{ email: para }], subject: asunto, textContent: texto }),
    signal: AbortSignal.timeout(ESPERA_MS),
  });
}
