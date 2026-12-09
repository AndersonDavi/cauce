import { Inject, Injectable, Logger } from "@nestjs/common";
import { CONFIG, type Config } from "../config.js";
import type { MensajeQvac, TurnoQvac } from "./chat.tipos.js";
import { MAXIMO_TOKENS, TIEMPOS_POR_DEFECTO, type TiemposQvac } from "./ia.tipos.js";

/** Respuestas con las que vale la pena reintentar: el servidor está ocupado o no alcanzó a responder. */
const REINTENTABLES = new Set([429, 502, 503, 504]);

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

/** La parte de la respuesta del servidor que se usa. */
interface Opcion {
  finish_reason?: string;
  message?: { content?: unknown; tool_calls?: { id?: unknown; function?: { name?: unknown; arguments?: unknown } }[] };
}

/**
 * Cliente del servidor de inferencia de QVAC (API compatible con OpenAI). Es la única salida hacia un modelo: no hay
 * otro proveedor. Nunca lanza: si el servidor no está configurado, no responde o responde mal, devuelve null y quien
 * llama decide qué hacer (la plantilla, o avisar que el asistente no está disponible). El token no se escribe en logs
 * ni en errores.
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
    const opcion = await this.pedir(
      {
        max_tokens: MAXIMO_TOKENS,
        messages: [
          { role: "system", content: sistema },
          { role: "user", content: usuario },
        ] satisfies MensajeQvac[],
      },
      this.tiempos.intentos,
    );
    const texto = opcion?.message?.content;
    return typeof texto === "string" && texto.trim() ? texto : null;
  }

  /** Una ronda de conversación con herramientas: el modelo responde con texto, con consultas o con las dos cosas. */
  async conversar(mensajes: MensajeQvac[], herramientas: object[], maxTokens: number, obligarConsulta = false): Promise<TurnoQvac | null> {
    const peticion = { max_tokens: maxTokens, messages: mensajes, tools: herramientas, tool_choice: obligarConsulta ? "required" : "auto" };
    const opcion = await this.pedir(peticion, this.tiempos.intentosChat ?? this.tiempos.intentos);
    if (!opcion) return null;
    const texto = opcion.message?.content;
    const llamadas = (opcion.message?.tool_calls ?? []).flatMap((llamada, i) => {
      const nombre = llamada.function?.name;
      if (typeof nombre !== "string") return [];
      const argumentos = llamada.function?.arguments;
      return [{ id: typeof llamada.id === "string" ? llamada.id : `consulta-${i}`, nombre, argumentos: typeof argumentos === "string" ? argumentos : JSON.stringify(argumentos ?? {}) }];
    });
    return { texto: typeof texto === "string" && texto.trim() ? texto : null, llamadas };
  }

  /** La llamada al servidor, con reintento si está ocupado. Devuelve la respuesta del modelo o null. */
  private async pedir(peticion: Record<string, unknown>, intentos: number): Promise<Opcion | null> {
    const qvac = this.config.qvac;
    if (!qvac) return null;

    const cuerpo = JSON.stringify({
      ...(qvac.modelo ? { model: qvac.modelo } : {}),
      temperature: 0.2,
      // Redactar o consultar a partir de datos no necesita razonamiento, y sin él la respuesta llega en un par de segundos.
      reasoning_effort: "none",
      ...peticion,
    });
    const cabeceras = { "Content-Type": "application/json; charset=utf-8", ...(qvac.clave ? { Authorization: `Bearer ${qvac.clave}` } : {}) };

    for (let intento = 1; intento <= intentos; intento++) {
      try {
        const respuesta = await fetch(`${qvac.url}/v1/chat/completions`, { method: "POST", headers: cabeceras, body: cuerpo, signal: AbortSignal.timeout(this.tiempos.limiteMs) });
        if (respuesta.ok) {
          const opcion = ((await respuesta.json()) as { choices?: Opcion[] }).choices?.[0];
          // Cortado por el límite de tokens: el texto quedó a medias (o vacío, si se los gastó razonando).
          if (opcion?.finish_reason === "length") {
            this.log.warn("El modelo se quedó sin tokens antes de terminar");
            return null;
          }
          const texto = opcion?.message?.content;
          if ((typeof texto === "string" && texto.trim()) || opcion?.message?.tool_calls?.length) return opcion!;
          this.log.warn("El servidor respondió sin texto");
          return null;
        }
        await respuesta.body?.cancel();
        if (!REINTENTABLES.has(respuesta.status)) {
          this.log.warn(respuesta.status === 401 || respuesta.status === 403 ? "El servidor rechazó el token (QVAC_API_KEY)" : `El servidor respondió ${respuesta.status}`);
          return null;
        }
        this.log.warn(`El servidor respondió ${respuesta.status} (intento ${intento} de ${intentos})`);
      } catch (error) {
        // Sin el mensaje completo del error: puede traer la URL, y nunca debe traer cabeceras.
        const motivo = error instanceof Error && error.name === "TimeoutError" ? "no respondió a tiempo" : "no se pudo conectar";
        this.log.warn(`El servidor ${motivo} (intento ${intento} de ${intentos})`);
      }
      if (intento < intentos) await esperar(this.tiempos.esperaMs * intento);
    }
    return null;
  }
}
