import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ChatService } from "./chat.service.js";
import { LARGO_MENSAJE_CHAT, MAXIMO_MENSAJES } from "./chat.tipos.js";
import { IaService } from "./ia.service.js";
import { CANALES } from "./ia.tipos.js";

// Quién puede usarlas lo decide el contrato (RUTAS.redactar y RUTAS.chat): planeación y campo.
@ApiTags("IA")
@ApiBearerAuth()
@Controller()
export class IaController {
  constructor(
    @Inject(IaService) private readonly ia: IaService,
    @Inject(ChatService) private readonly asistente: ChatService,
  ) {}

  @Post("ia/redactar")
  @HttpCode(200)
  @ApiOperation({ summary: "Redacta con QVAC a partir de datos ya calculados; sin QVAC responde con una plantilla (fuente: plantilla)" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["tipo", "id"],
      properties: {
        tipo: { type: "string", enum: ["zona", "ficha_familia", "mensaje"] },
        id: { type: "string", description: "zona: id_zona. ficha_familia: id_hogar. mensaje: id_zona (a la zona) o id_hogar (solo si acepta notificaciones)" },
        canal: { type: "string", enum: [...CANALES], description: "Solo para mensaje: define el largo máximo (un SMS, 160 caracteres)" },
      },
    },
  })
  redactar(@Body() cuerpo: unknown) {
    return this.ia.redactar(cuerpo);
  }

  @Post("ia/chat")
  @HttpCode(200)
  @ApiOperation({ summary: "Asistente de preguntas libres: el modelo consulta los resultados del motor con herramientas y responde con esas cifras" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["mensajes"],
      properties: {
        mensajes: {
          type: "array",
          maxItems: MAXIMO_MENSAJES,
          description: "La conversación completa (el servidor no la guarda). El último mensaje debe ser del usuario",
          items: { type: "object", required: ["rol", "texto"], properties: { rol: { type: "string", enum: ["usuario", "asistente"] }, texto: { type: "string", maxLength: LARGO_MENSAJE_CHAT } } },
        },
      },
      example: { mensajes: [{ rol: "usuario", texto: "¿Qué zonas atiendo primero y por qué?" }] },
    },
  })
  chat(@Body() cuerpo: unknown) {
    return this.asistente.responder(cuerpo);
  }
}
