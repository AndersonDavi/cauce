import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { IaService } from "./ia.service.js";
import { CANALES } from "./ia.tipos.js";

// Quién puede usarla lo decide el contrato (RUTAS.redactar): planeación y campo.
@ApiTags("IA")
@ApiBearerAuth()
@Controller()
export class IaController {
  constructor(@Inject(IaService) private readonly ia: IaService) {}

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
}
