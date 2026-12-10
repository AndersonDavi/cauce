import { Inject, Injectable, Logger } from "@nestjs/common";
import type { EstadoIA } from "@cauce/contrato";
import { CONFIG, type Config } from "../config.js";
import type { MensajeQvac, TurnoQvac } from "./chat.tipos.js";
import { MAXIMO_TOKENS, TIEMPOS_POR_DEFECTO, type TiemposQvac } from "./ia.tipos.js";

/** Respuestas con las que vale la pena reintentar: el servidor está ocupado o no alcanzó a responder. */
const REINTENTABLES = new Set([429, 502, 503, 504]);

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

/** Cada cuánto se vuelve a preguntar al servidor qué modelo sirve (para GET /ia/estado). */
const VIGENCIA_ESTADO_MS = 30_000;
const LIMITE_ESTADO_MS = 3_000;

/** Lo que el servidor cuenta de una respuesta: tokens y tiempos (llama.cpp). Nada del texto. */
interface Medicion {
  model?: unknown;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  timings?: { prompt_ms?: unknown; predicted_ms?: unknown; predicted_per_second?: unknown };
}

/** Qué contestó el servidor la última vez que se le preguntó por sus modelos. */
interface ServidorVisto {
  modelo: string | null;
  servidor: string;
  disponible: boolean;
  cuando: number;
}

/** Sin servidor configurado la API redacta con plantillas; así se lee en el panel de la demo. */
const SIN_MODELO = "Sin modelo: respuestas de plantilla";
const SIN_SERVIDOR = "Sin servidor de QVAC configurado";

/**
 * Dónde corre el servidor, por su dirección. «local»: este mismo equipo (o el anfitrión, desde Docker). «red»: una IP
 * privada o un nombre .local. «remoto»: cualquier otra cosa, que se usa por API.
 */
export function ubicacionQvac(url: string): "local" | "red" | "remoto" {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return "remoto";
  }
  if (host === "localhost" || host.endsWith(".localhost") || host === "host.docker.internal" || host === "::1" || /^127\./.test(host)) return "local";
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) || host.endsWith(".local") || /^f[cd]/.test(host)) return "red";
  return "remoto";
}

const numero = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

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
  /** Cifras de la última respuesta del modelo, para GET /ia/estado. */
  private ultima: EstadoIA["ultima"] = null;
  private modeloVisto: string | null = null;
  private servidorVisto: ServidorVisto | null = null;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    if (config.qvac) this.tiempos.limiteMs = config.qvac.limiteMs;
  }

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

  /**
   * Dónde corre la IA, para la demo: el modelo que sirve el servidor y las cifras de la última respuesta. Sin el token
   * ni el texto de la conversación. Sin servidor configurado, la API redacta con plantillas.
   */
  async estado(): Promise<EstadoIA> {
    const qvac = this.config.qvac;
    if (!qvac) return { modelo: SIN_MODELO, servidor: SIN_SERVIDOR, ubicacion: null, disponible: false, ultima: null };
    if (!this.servidorVisto || Date.now() - this.servidorVisto.cuando > VIGENCIA_ESTADO_MS) this.servidorVisto = await this.consultarServidor();
    const visto = this.servidorVisto;
    return { modelo: qvac.modelo ?? visto.modelo ?? this.modeloVisto ?? "Modelo sin identificar", servidor: visto.servidor, ubicacion: ubicacionQvac(qvac.url), disponible: visto.disponible, ultima: this.ultima };
  }

  /** GET /v1/models: qué modelo sirve y quién lo sirve ("llamacpp"). Si no responde, se marca como no disponible. */
  private async consultarServidor(): Promise<ServidorVisto> {
    const qvac = this.config.qvac!;
    const cuando = Date.now();
    try {
      const r = await fetch(`${qvac.url}/v1/models`, { headers: qvac.clave ? { Authorization: `Bearer ${qvac.clave}` } : {}, signal: AbortSignal.timeout(LIMITE_ESTADO_MS) });
      if (!r.ok) {
        await r.body?.cancel();
        return { modelo: null, servidor: "QVAC", disponible: false, cuando };
      }
      const modelos = ((await r.json()) as { data?: { id?: unknown; owned_by?: unknown }[] }).data ?? [];
      const elegido = modelos.find((m) => m.id === qvac.modelo) ?? modelos[0];
      const dueno = typeof elegido?.owned_by === "string" ? elegido.owned_by : null;
      return {
        modelo: typeof elegido?.id === "string" ? elegido.id : null,
        servidor: dueno ? `QVAC (${dueno === "llamacpp" ? "llama.cpp" : dueno})` : "QVAC",
        disponible: true,
        cuando,
      };
    } catch {
      return { modelo: null, servidor: "QVAC", disponible: false, cuando };
    }
  }

  /** Anota tokens y tiempos de una respuesta. Si el servidor no trae sus tiempos, se usa lo que tardó la llamada. */
  private registrar(medicion: Medicion, msMedidos: number): void {
    const entrada = numero(medicion.usage?.prompt_tokens) ?? 0;
    const salida = numero(medicion.usage?.completion_tokens) ?? 0;
    const msPrompt = numero(medicion.timings?.prompt_ms);
    const msPrediccion = numero(medicion.timings?.predicted_ms);
    const ms = msPrompt !== null && msPrediccion !== null ? msPrompt + msPrediccion : msMedidos;
    // Sin los tiempos del servidor, la velocidad sale de lo que tardó la llamada completa.
    const porSegundo = numero(medicion.timings?.predicted_per_second) ?? (salida && ms > 0 ? (salida * 1000) / ms : 0);
    if (typeof medicion.model === "string") this.modeloVisto = medicion.model;
    this.ultima = {
      fecha: new Date().toISOString(),
      ms_total: Math.round(ms),
      tokens_entrada: entrada,
      tokens_salida: salida,
      tokens_por_segundo: Math.round(porSegundo * 10) / 10,
    };
  }

  /** La llamada al servidor, con reintento si está ocupado. Devuelve la respuesta del modelo o null. */
  private async pedir(peticion: Record<string, unknown>, intentos: number): Promise<Opcion | null> {
    const qvac = this.config.qvac;
    if (!qvac) return null;

    // Qwen3 en local: `/no_think` en el mensaje de sistema evita que razone antes de responder.
    if (qvac.sinRazonar && Array.isArray(peticion.messages)) {
      const mensajes = peticion.messages as { role: string; content: unknown }[];
      peticion = { ...peticion, messages: mensajes.map((m, i) => (i === mensajes.findIndex((x) => x.role === "system") && typeof m.content === "string" ? { ...m, content: `${m.content}
/no_think` } : m)) };
    }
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
        const inicio = performance.now();
        const respuesta = await fetch(`${qvac.url}/v1/chat/completions`, { method: "POST", headers: cabeceras, body: cuerpo, signal: AbortSignal.timeout(this.tiempos.limiteMs) });
        if (respuesta.ok) {
          const datos = (await respuesta.json()) as Medicion & { choices?: Opcion[] };
          this.registrar(datos, performance.now() - inicio);
          const opcion = datos.choices?.[0];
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
