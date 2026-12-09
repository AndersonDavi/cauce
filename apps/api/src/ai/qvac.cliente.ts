import { Inject, Injectable, Logger } from "@nestjs/common";
import { CONFIG, type Config } from "../config.js";
import { MAXIMO_TOKENS, TIEMPOS_POR_DEFECTO, type TiemposQvac } from "./ia.tipos.js";

/** Respuestas con las que vale la pena reintentar: el servidor está ocupado o no alcanzó a responder. */
const REINTENTABLES = new Set([429, 502, 503, 504]);

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

/**
 * Cliente del servidor de inferencia de QVAC (API compatible con OpenAI). Es la única salida hacia un modelo: no hay
 * otro proveedor. Nunca lanza: si el servidor no está configurado, no responde o responde mal, devuelve null y quien
 * llama usa la plantilla. El token no se escribe en logs ni en errores.
 */
@Injectable()
export class QvacCliente {
  private readonly log = new Logger("QVAC");
  /** Se pueden acortar en los tests. */
  tiempos: TiemposQvac = { ...TIEMPOS_POR_DEFECTO };

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  get configurado(): boolean {
    return this.config.qvac !== null;
  }

  /** Texto de la respuesta del modelo (sin su razonamiento), o null. */
  async completar(sistema: string, usuario: string): Promise<string | null> {
    const qvac = this.config.qvac;
    if (!qvac) return null;

    const cuerpo = JSON.stringify({
      ...(qvac.modelo ? { model: qvac.modelo } : {}),
      temperature: 0.2,
      max_tokens: MAXIMO_TOKENS,
      // Redactar a partir de una lista de datos no necesita razonamiento, y sin él la respuesta llega en un par de segundos.
      reasoning_effort: "none",
      messages: [
        { role: "system", content: sistema },
        { role: "user", content: usuario },
      ],
    });
    const cabeceras = { "Content-Type": "application/json; charset=utf-8", ...(qvac.clave ? { Authorization: `Bearer ${qvac.clave}` } : {}) };

    for (let intento = 1; intento <= this.tiempos.intentos; intento++) {
      try {
        const respuesta = await fetch(`${qvac.url}/v1/chat/completions`, { method: "POST", headers: cabeceras, body: cuerpo, signal: AbortSignal.timeout(this.tiempos.limiteMs) });
        if (respuesta.ok) {
          const datos = (await respuesta.json()) as { choices?: { finish_reason?: string; message?: { content?: unknown } }[] };
          const opcion = datos.choices?.[0];
          const texto = opcion?.message?.content;
          // Cortado por el límite de tokens: el texto quedó a medias (o vacío, si se los gastó razonando).
          if (typeof texto === "string" && texto.trim() && opcion?.finish_reason !== "length") return texto;
          this.log.warn(opcion?.finish_reason === "length" ? "El modelo se quedó sin tokens antes de terminar el texto" : "El servidor respondió sin texto");
          return null;
        }
        await respuesta.body?.cancel();
        if (!REINTENTABLES.has(respuesta.status)) {
          this.log.warn(respuesta.status === 401 || respuesta.status === 403 ? "El servidor rechazó el token (QVAC_API_KEY)" : `El servidor respondió ${respuesta.status}`);
          return null;
        }
        this.log.warn(`El servidor respondió ${respuesta.status} (intento ${intento} de ${this.tiempos.intentos})`);
      } catch (error) {
        // Sin el mensaje completo del error: puede traer la URL, y nunca debe traer cabeceras.
        const motivo = error instanceof Error && error.name === "TimeoutError" ? "no respondió a tiempo" : "no se pudo conectar";
        this.log.warn(`El servidor ${motivo} (intento ${intento} de ${this.tiempos.intentos})`);
      }
      if (intento < this.tiempos.intentos) await esperar(this.tiempos.esperaMs);
    }
    return null;
  }
}
