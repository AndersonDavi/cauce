import { Inject, Injectable, Logger } from "@nestjs/common";
import type { RespuestaChat } from "@cauce/contrato";
import { ErrorApi } from "../common/errores.filter.js";
import { DatosService } from "../data/datos.service.js";
import { ModeloService } from "../model/modelo.service.js";
import { EsquemaChat, LARGO_MENSAJE_CHAT, MAXIMO_MENSAJES, MAXIMO_RONDAS, MENSAJES_AL_MODELO, TOKENS_POR_RONDA, type ContextoChat, type MensajeQvac } from "./chat.tipos.js";
import { DEFINICIONES, ejecutarHerramienta } from "./herramientas.js";
import { QvacCliente } from "./qvac.cliente.js";
import { cifrasAjenas, limpiarChat } from "./revision.js";

const INSTRUCCIONES = [
  "Eres el asistente de Cauce, la herramienta de prevención del riesgo de desastres de Barranquilla. Respondes a funcionarios de planeación y de campo, en español claro y breve.",
  "Reglas:",
  "- Todo dato sale de las consultas (herramientas). Consulta antes de responder; si la conversación ya trae el dato, úsalo.",
  "- No inventes cifras ni las calcules por tu cuenta: ni porcentajes, ni sumas, ni restas. Copia las cifras como vienen.",
  "- El riesgo de un inmueble va de 0 a 100 y tiene cuatro niveles: bajo, medio, alto y crítico. La posición 1 es el inmueble más urgente y el puesto 1, la zona más urgente.",
  "- Los costos y presupuestos van en millones de pesos.",
  "- No tienes datos personales de los hogares (nombres, teléfonos ni direcciones). Si te los piden, di que se consultan en la ficha del inmueble.",
  "- Si la pregunta no es sobre el riesgo, las zonas, los inmuebles, las emergencias o el plan de prevención, responde en una frase que solo ayudas con eso.",
  "- Texto plano, sin Markdown: sin negritas ni títulos. Puedes usar listas con guion. Sé breve y no cierres con preguntas de cortesía.",
].join("\n");

const NO_DISPONIBLE = "El asistente no está disponible en este momento. Intenta de nuevo en un minuto.";

/**
 * Asistente de preguntas libres con QVAC. El modelo decide qué consultar y cómo explicarlo, pero los números salen
 * de las herramientas, que leen los resultados del motor. La respuesta se revisa: si trae una cifra que no salió de
 * las consultas se le pide una corrección y, si insiste, se entrega marcada como no verificada.
 */
@Injectable()
export class ChatService {
  private readonly log = new Logger("Chat");

  constructor(
    @Inject(ModeloService) private readonly modelo: ModeloService,
    @Inject(DatosService) private readonly datos: DatosService,
    @Inject(QvacCliente) private readonly qvac: QvacCliente,
  ) {}

  async responder(cuerpo: unknown): Promise<RespuestaChat> {
    const leida = EsquemaChat.safeParse(cuerpo);
    if (!leida.success) {
      throw new ErrorApi(400, `Hay que enviar mensajes: entre 1 y ${MAXIMO_MENSAJES}, cada uno con rol (usuario o asistente) y texto de hasta ${LARGO_MENSAJE_CHAT} caracteres; el último debe ser del usuario`);
    }
    if (!this.qvac.configurado) throw new ErrorApi(503, "El asistente no está configurado en este servidor (falta QVAC_URL)");

    const contexto = await this.contexto();
    const conversacion = leida.data.mensajes.slice(-MENSAJES_AL_MODELO);
    const mensajes: MensajeQvac[] = [
      { role: "system", content: INSTRUCCIONES },
      ...conversacion.map((m): MensajeQvac => (m.rol === "usuario" ? { role: "user", content: m.texto } : { role: "assistant", content: m.texto })),
    ];
    // De dónde puede salir una cifra: lo ya dicho en la conversación, las instrucciones y lo que devuelvan las consultas.
    const fuentes = [INSTRUCCIONES, ...leida.data.mensajes.map((m) => m.texto)];
    const consultas = new Set<string>();
    let corregida = false;

    for (let ronda = 1; ronda <= MAXIMO_RONDAS; ronda++) {
      const turno = await this.qvac.conversar(mensajes, DEFINICIONES, TOKENS_POR_RONDA);
      if (!turno) throw new ErrorApi(503, NO_DISPONIBLE);

      if (turno.llamadas.length) {
        mensajes.push({ role: "assistant", content: turno.texto, tool_calls: turno.llamadas.map((l) => ({ id: l.id, type: "function", function: { name: l.nombre, arguments: l.argumentos } })) });
        for (const llamada of turno.llamadas) {
          const { titulo, resultado } = ejecutarHerramienta(llamada.nombre, llamada.argumentos, contexto);
          const contenido = JSON.stringify(resultado);
          if (titulo) consultas.add(titulo);
          fuentes.push(contenido);
          mensajes.push({ role: "tool", tool_call_id: llamada.id, content: contenido });
        }
        continue;
      }

      const texto = limpiarChat(turno.texto ?? "");
      if (!texto) throw new ErrorApi(503, NO_DISPONIBLE);
      const ajenas = cifrasAjenas(texto, fuentes);
      if (!ajenas.length) return { texto, consultas: [...consultas], cifras_verificadas: true };
      if (corregida) {
        this.log.warn("La respuesta trae cifras que no salieron de las consultas: se entrega marcada como no verificada");
        return { texto, consultas: [...consultas], cifras_verificadas: false };
      }
      corregida = true;
      mensajes.push(
        { role: "assistant", content: turno.texto },
        { role: "user", content: `Tu respuesta trae cifras que no están en los datos consultados: ${ajenas.join(", ")}. Reescríbela usando solo cifras que estén en las consultas, sin calcular nada; si te falta un dato, consúltalo.` },
      );
    }

    this.log.warn(`El modelo no terminó en ${MAXIMO_RONDAS} rondas`);
    throw new ErrorApi(503, "El asistente no logró responder esa pregunta. Prueba con una más concreta.");
  }

  /** Los datos vigentes sobre los que consultan las herramientas. */
  private async contexto(): Promise<ContextoChat> {
    const [calculo, eventos, costos, parametros] = await Promise.all([this.modelo.calculo(), this.datos.eventos(), this.datos.costos(), this.modelo.parametros()]);
    return { calculo, eventos, costos, parametros };
  }
}
