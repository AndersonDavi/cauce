import type { Usuario } from "@cauce/contrato";
import { UsuarioActual } from "../auth/sesion.guard.js";
import { Body, Controller, Get, HttpCode, Inject, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ChatService } from "./chat.service.js";
import { LARGO_PREGUNTA, MAXIMO_HISTORIAL } from "./chat.tipos.js";
import { IaService } from "./ia.service.js";
import { CANALES } from "./ia.tipos.js";
import { QvacCliente } from "./qvac.cliente.js";

// Quién puede usarlas lo decide el contrato: redactar, planeación y campo; preguntar, todos los funcionarios.
@ApiTags("IA")
@ApiBearerAuth()
@Controller()
export class IaController {
  constructor(
    @Inject(IaService) private readonly ia: IaService,
    @Inject(ChatService) private readonly asistente: ChatService,
    @Inject(QvacCliente) private readonly qvac: QvacCliente,
  ) {}

  @Get("ia/estado")
  @ApiOperation({ summary: "Dónde corre la IA: modelo del servidor de QVAC y tokens y tiempos de la última respuesta (sin el texto ni el token)" })
  estado() {
    return this.qvac.estado();
  }

  @Post("ia/redactar")
  @HttpCode(200)
  @ApiOperation({ summary: "Redacta con QVAC a partir de datos ya calculados; sin QVAC responde con una plantilla (fuente: plantilla)" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["tipo", "id"],
      properties: {
        tipo: { type: "string", enum: ["zona", "mensaje"] },
        id: { type: "string", description: "zona: id_zona. mensaje: id_zona (a la zona) o id_hogar (solo si acepta notificaciones)" },
        canal: { type: "string", enum: [...CANALES], description: "Solo para mensaje: define el largo máximo (un SMS, 160 caracteres)" },
      },
    },
  })
  redactar(@Body() cuerpo: unknown) {
    return this.ia.redactar(cuerpo);
  }

  @Post("ia/preguntar")
  @HttpCode(200)
  @ApiOperation({ summary: "Asistente: el modelo consulta los resultados del motor con herramientas y responde con esas cifras; sin QVAC responde con plantilla" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["pregunta"],
      properties: {
        pregunta: { type: "string", maxLength: LARGO_PREGUNTA },
        historial: {
          type: "array",
          maxItems: MAXIMO_HISTORIAL,
          description: "Los mensajes anteriores de la conversación (el servidor no la guarda)",
          items: { type: "object", required: ["de", "texto"], properties: { de: { type: "string", enum: ["usuario", "asistente"] }, texto: { type: "string" } } },
        },
        vista: { type: "string", description: "Pantalla de la app desde la que se pregunta" },
      },
      example: { pregunta: "¿Qué zonas atiendo primero, con qué medida y por qué?", historial: [], vista: "territorio" },
    },
  })
  preguntar(@Body() cuerpo: unknown, @UsuarioActual() usuario: Usuario) {
    return this.asistente.responder(cuerpo, usuario);
  }
}
